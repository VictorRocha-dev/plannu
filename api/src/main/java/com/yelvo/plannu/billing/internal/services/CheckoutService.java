package com.yelvo.plannu.billing.internal.services;

import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.PlanPrices;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.config.BillingProperties;
import com.yelvo.plannu.billing.internal.dto.BillingResponse;
import com.yelvo.plannu.billing.internal.dto.CheckoutResponse;
import com.yelvo.plannu.billing.internal.dto.PaymentHistoryResponse;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway;
import com.yelvo.plannu.billing.internal.rules.BillingDates;
import com.yelvo.plannu.billing.internal.rules.Cpf;
import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * What the subscription screen does: "Assinar" (Asaas customer and subscription, then the hosted invoice), "Cancelar" and
 * the payment history. Port of web/src/server/billing/service.ts. No call to Asaas runs inside a database transaction (a slow
 * answer would hold a pooled connection): each step reads or writes on its own, through {@link SubscriptionService}.
 * The CPF is only passed on to Asaas: it is never stored and never logged.
 */
@Service
public class CheckoutService {

	private static final Logger log = LoggerFactory.getLogger(CheckoutService.class);
	private static final Set<String> OPEN = Set.of("PENDING", "OVERDUE");

	private final SubscriptionService subscriptions;
	private final PaymentGateway gateway;
	private final PlanPrices prices;
	private final BillingProperties properties;
	/** Real time, not the Clock bean of the app: a test that moves "today" far ahead must not make every subscription lapse. */
	private final Clock clock = Clock.system(BillingDates.BRASILIA);

	CheckoutService(SubscriptionService subscriptions, PaymentGateway gateway, PlanPrices prices, BillingProperties properties) {
		this.properties = properties;
		this.subscriptions = subscriptions;
		this.gateway = gateway;
		this.prices = prices;
	}

	/**
	 * Makes sure there is an Asaas customer (the CPF is needed only the first time), reuses the open charge of the same plan
	 * or creates the subscription, and answers the Asaas invoice URL. The first charge is due today, or when the paid
	 * period of a canceled subscription ends, so subscribing early loses no day.
	 */
	public CheckoutResponse subscribe(UserRef user, Plan plan, String cpf) {
		requireEnabled();
		if (!prices.offered(plan)) {
			throw ProblemException.invalid("plan", "Esse plano não está disponível.");
		}
		Subscription row = subscriptions.load(user).orElseThrow(() -> ProblemException.notFound("Assinatura não encontrada. Entre de novo."));
		if (row.status() == SubscriptionStatus.ACTIVE || row.status() == SubscriptionStatus.COMP) {
			throw ProblemException.conflict("Sua assinatura já está ativa.");
		}
		try {
			String customer = row.asaasCustomerId() != null ? row.asaasCustomerId() : createCustomer(user, cpf);

			// A subscription already created for this plan, still unpaid: its open charge is the one to pay.
			String previous = row.status() == SubscriptionStatus.CANCELED ? null : row.asaasSubscriptionId();
			if (previous != null) {
				String reusable = openInvoice(previous, plan);
				if (reusable != null) {
					if (row.plan() != plan) {
						subscriptions.update(user, s -> s.withPlan(plan));
					}
					return new CheckoutResponse(reusable);
				}
			}

			LocalDate today = LocalDate.now(clock);
			LocalDate paidEnd = row.status() == SubscriptionStatus.CANCELED ? row.currentPeriodEnd() : null;
			LocalDate startsOn = BillingDates.laterDay(today, paidEnd);
			PaymentGateway.GatewaySubscription created = createSubscription(new PaymentGateway.SubscriptionInput(customer,
				prices.chargeCents(plan), plan.name(), startsOn, "Plannu " + plan.label().toLowerCase(), user.id().toString(),
				successUrl()));
			// The new id is stored before the old subscription goes (the old id stays in the history table, so a refund
			// of it still reaches this account).
			subscriptions.update(user, s -> s.withAsaasSubscription(created.id()).withPlan(plan).withChargeCents(prices.chargeCents(plan)));
			if (previous != null && !previous.equals(created.id())) {
				try {
					gateway.cancelSubscription(previous);
				}
				catch (AsaasException e) {
					log.warn("Billing: could not remove the replaced subscription ({})", e.kind());
				}
			}
			String url = firstOpenInvoice(created.id());
			if (url == null) {
				throw ProblemException.unavailable("A cobrança ainda está sendo gerada. Tente de novo em instantes.");
			}
			return new CheckoutResponse(url);
		}
		catch (AsaasException e) {
			throw BillingProblems.of(e);
		}
	}

	/** Removes the subscription in Asaas (no new charges); the paid period stays usable until its end. */
	public BillingResponse cancel(UserRef user) {
		requireEnabled();
		Subscription row = subscriptions.load(user).orElse(null);
		if (row == null || row.asaasSubscriptionId() == null || row.status() == SubscriptionStatus.CANCELED
				|| row.status() == SubscriptionStatus.COMP) {
			throw ProblemException.conflict("Não há assinatura para cancelar.");
		}
		try {
			gateway.cancelSubscription(row.asaasSubscriptionId());
		}
		catch (AsaasException e) {
			// Already removed in Asaas (for example in its panel): only the local state is left to update.
			if (e.kind() != AsaasException.Kind.HTTP || e.status() != 404) {
				throw BillingProblems.of(e);
			}
		}
		// The link to the canceled subscription is dropped (its id stays in the history): a late payment event of it can
		// extend what was paid but can never turn the account active again.
		subscriptions.update(user, s -> s.withStatus(SubscriptionStatus.CANCELED).withAsaasSubscription(null));
		return subscriptions.overview(user);
	}

	/** The account's charges in Asaas, newest first; empty before the first "Assinar", unavailable when Asaas cannot answer. */
	public PaymentHistoryResponse history(UserRef user) {
		requireEnabled();
		Subscription row = subscriptions.load(user).orElse(null);
		if (row == null || row.asaasCustomerId() == null) {
			return new PaymentHistoryResponse(true, List.of());
		}
		try {
			List<PaymentHistoryResponse.Entry> entries = gateway.listCustomerPayments(row.asaasCustomerId(), 24).stream()
				.filter(p -> !p.deleted())
				.map(p -> new PaymentHistoryResponse.Entry(p.id(), p.dueDate(), p.paidOn(), p.cents(), p.status(), p.method(),
					p.description(), p.invoiceUrl(), p.receiptUrl()))
				.sorted(Comparator.comparing(PaymentHistoryResponse.Entry::dueDate, Comparator.nullsLast(Comparator.reverseOrder())))
				.toList();
			return new PaymentHistoryResponse(true, entries);
		}
		catch (AsaasException e) {
			log.warn("Billing history unavailable: {} {}", e.kind(), e.status());
			return new PaymentHistoryResponse(false, List.of());
		}
	}

	/** The page Asaas sends the person back to after paying; null when the web address is not configured. */
	private String successUrl() {
		String web = properties.webUrl();
		return web == null || web.isBlank() ? null : web.strip().replaceAll("/+$", "") + "/assinatura/sucesso";
	}

	/**
	 * Asaas only accepts a return link on the domain registered in the account (a local address is refused with 400): the
	 * subscription is then made without it, and the screen finds out about the payment by asking (see SubscriptionService).
	 */
	private PaymentGateway.GatewaySubscription createSubscription(PaymentGateway.SubscriptionInput input) {
		try {
			return gateway.createSubscription(input);
		}
		catch (AsaasException e) {
			if (input.successUrl() == null || e.kind() != AsaasException.Kind.HTTP || e.status() != 400) {
				throw e;
			}
			log.warn("Billing: Asaas refused the return link; subscribing without it");
			return gateway.createSubscription(new PaymentGateway.SubscriptionInput(input.customerId(), input.valueCents(), input.cycle(),
				input.nextDueDate(), input.description(), input.externalReference(), null));
		}
	}

	private void requireEnabled() {
		if (!subscriptions.enabled()) {
			throw ProblemException.conflict(BillingProblems.DISABLED);
		}
	}

	private String createCustomer(UserRef user, String cpf) {
		if (!Cpf.isValid(cpf)) {
			throw ProblemException.invalid("cpf", "Informe um CPF válido.");
		}
		String name = user.name() != null && !user.name().isBlank() ? user.name().strip() : user.email();
		PaymentGateway.Customer customer = gateway.findOrCreateCustomer(new PaymentGateway.CustomerInput(name, user.email(),
			Cpf.digits(cpf), user.id().toString()));
		subscriptions.update(user, s -> s.withCustomer(customer.id()));
		return customer.id();
	}

	/** The invoice URL of the open charge of a live subscription of the plan's cycle; null when there is none. */
	private String openInvoice(String subscriptionId, Plan plan) {
		try {
			PaymentGateway.GatewaySubscription subscription = gateway.getSubscription(subscriptionId);
			if (subscription.deleted() || !"ACTIVE".equals(subscription.status()) || !plan.name().equals(subscription.cycle())) {
				return null;
			}
		}
		catch (AsaasException e) {
			if (e.kind() == AsaasException.Kind.HTTP && e.status() == 404) {
				return null;
			}
			throw e;
		}
		return firstOpenInvoice(subscriptionId);
	}

	private String firstOpenInvoice(String subscriptionId) {
		return gateway.listSubscriptionPayments(subscriptionId).stream()
			.filter(p -> !p.deleted() && OPEN.contains(p.status()) && p.invoiceUrl() != null)
			.map(PaymentGateway.Payment::invoiceUrl).findFirst().orElse(null);
	}

}
