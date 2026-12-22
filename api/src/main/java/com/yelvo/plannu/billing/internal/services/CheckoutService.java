package com.yelvo.plannu.billing.internal.services;

import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.PlanPrices;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.dto.BillingResponse;
import com.yelvo.plannu.billing.internal.dto.PaymentHistoryResponse;
import com.yelvo.plannu.billing.internal.dto.PaymentMethodRequest;
import com.yelvo.plannu.billing.internal.dto.SubscribeRequest;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway;
import com.yelvo.plannu.billing.internal.rules.BillingDates;
import com.yelvo.plannu.billing.internal.rules.AttemptLimiter;
import com.yelvo.plannu.billing.internal.rules.PaymentInput;
import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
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

	private final SubscriptionService subscriptions;
	private final PaymentGateway gateway;
	private final PlanPrices prices;
	private final AttemptLimiter cardAttempts = new AttemptLimiter(5, java.time.Duration.ofMinutes(15));
	private final java.util.concurrent.locks.Lock[] locks = java.util.stream.Stream.generate(java.util.concurrent.locks.ReentrantLock::new)
		.limit(64).toArray(java.util.concurrent.locks.Lock[]::new);
	/** Real time, not the Clock bean of the app: a test that moves "today" far ahead must not make every subscription lapse. */
	private final Clock clock = Clock.system(BillingDates.BRASILIA);

	CheckoutService(SubscriptionService subscriptions, PaymentGateway gateway, PlanPrices prices) {
		this.subscriptions = subscriptions;
		this.gateway = gateway;
		this.prices = prices;
	}

	/**
	 * Subscribes without leaving Plannu: makes sure there is an Asaas customer, takes the open charge when the same plan and
	 * method were already asked for (a double click or a retry never charges twice), replaces any other pending charge (the old
	 * subscription is removed before the new one is made, so two are never alive), and creates the subscription with Pix, boleto
	 * or the card. A card is validated and charged by Asaas right away: approved is ACTIVE, refused is 422 {@code card_refused}.
	 * The first charge is due today, or when the paid period of a canceled subscription ends.
	 *
	 * @param remoteIp the IP address of the buyer, which Asaas asks for with a card
	 */
	public BillingResponse subscribe(UserRef user, SubscribeRequest request, String remoteIp) {
		requireEnabled();
		Plan plan = request.plan();
		if (!prices.offered(plan)) {
			throw ProblemException.invalid("plan", "Esse plano não está disponível.");
		}
		return serialized(user, () -> {
			Subscription row = subscriptions.load(user).orElseThrow(() -> ProblemException.notFound("Assinatura não encontrada. Entre de novo."));
			refuseWhenFree(user);
			if (row.status() == SubscriptionStatus.ACTIVE || row.status() == SubscriptionStatus.COMP) {
				throw ProblemException.coded(HttpStatus.CONFLICT, "already_subscribed", "Sua assinatura já está ativa.");
			}
			PaymentInput.Checked input = PaymentInput.check(request.method(), request.holder(), request.card(),
				row.asaasCustomerId() == null, user.email(), YearMonth.now(clock));
			if (isRepeat(row, plan, request.method()) && stillWaiting(user)) {
				return subscriptions.overview(user);
			}
			allowAttempt(user, request.method());
			try {
				String customer = row.asaasCustomerId() != null ? row.asaasCustomerId() : createCustomer(user, input);
				removeOldSubscription(user, row);
				LocalDate today = LocalDate.now(clock);
				LocalDate paidEnd = row.status() == SubscriptionStatus.CANCELED ? row.currentPeriodEnd() : null;
				LocalDate startsOn = BillingDates.laterDay(today, paidEnd);
				PaymentGateway.GatewaySubscription created = gateway.createSubscription(new PaymentGateway.SubscriptionInput(customer,
					request.method(), prices.chargeCents(plan), plan.name(), startsOn, "Plannu " + plan.label().toLowerCase(),
					user.id().toString(), input.card(), input.card() == null ? null : input.holder(), input.card() == null ? null : remoteIp));
				PaymentGateway.CardOnFile card = created.card();
				subscriptions.update(user, s -> s.withAsaasSubscription(created.id()).withPlan(plan).withNextPlan(null, null)
					.withChargeCents(prices.chargeCents(plan))
					.withPayment(request.method(), card == null ? null : card.brand(), card == null ? null : card.last4()));
			}
			catch (AsaasException e) {
				throw failure(request.method(), e);
			}
			// Paid means paid: the access opens only when Asaas says the charge was confirmed (asked right now for a card).
			subscriptions.refreshNow(user);
			return subscriptions.overview(user);
		});
	}

	/**
	 * Changes how the account pays from the next charge on: Pix or boleto, or a new card (also to swap the card). A charge that
	 * is already open keeps its type. An account that has not paid yet is subscribed again with the new method.
	 */
	public BillingResponse changePaymentMethod(UserRef user, PaymentMethodRequest request, String remoteIp) {
		requireEnabled();
		return serialized(user, () -> {
			Subscription row = subscriptions.load(user).orElseThrow(() -> ProblemException.notFound("Assinatura não encontrada. Entre de novo."));
			if (row.asaasSubscriptionId() == null || row.status() == SubscriptionStatus.CANCELED
					|| row.status() == SubscriptionStatus.EXPIRED || row.status() == SubscriptionStatus.COMP) {
				throw ProblemException.conflict("Você ainda não tem uma assinatura. Assine para escolher como pagar.");
			}
			if (row.status() == SubscriptionStatus.NONE) {
				// Nothing was paid yet: switching the method before paying replaces the pending charge.
				return subscribe(user, new SubscribeRequest(row.plan() == null ? Plan.MONTHLY : row.plan(), request.method(),
					request.holder(), request.card()), remoteIp);
			}
			PaymentInput.Checked input = PaymentInput.check(request.method(), request.holder(), request.card(), false, user.email(),
				YearMonth.now(clock));
			allowAttempt(user, request.method());
			String id = row.asaasSubscriptionId();
			try {
				PaymentGateway.CardOnFile card = null;
				if (request.method() != row.paymentMethod()) {
					gateway.updateSubscription(id, new PaymentGateway.SubscriptionChange(null, null, request.method()));
				}
				if (input.card() != null) {
					card = gateway.updateCreditCard(id, input.card(), input.holder(), remoteIp);
				}
				PaymentGateway.CardOnFile saved = card;
				subscriptions.update(user, s -> s.withPayment(request.method(), saved == null ? null : saved.brand(), saved == null ? null : saved.last4()));
			}
			catch (AsaasException e) {
				throw failure(request.method(), e);
			}
			return subscriptions.overview(user);
		});
	}

	/**
	 * Changes the plan from the next period on: the charge already generated keeps its price, the next ones use the new plan.
	 * Asking for the plan the account has now takes back a change that has not started.
	 */
	public BillingResponse changePlan(UserRef user, Plan plan) {
		requireEnabled();
		if (!prices.offered(plan)) {
			throw ProblemException.invalid("plan", "Esse plano não está disponível.");
		}
		return serialized(user, () -> {
			Subscription row = subscriptions.load(user).orElseThrow(() -> ProblemException.notFound("Assinatura não encontrada. Entre de novo."));
			if (row.asaasSubscriptionId() == null || row.plan() == null
					|| (row.status() != SubscriptionStatus.ACTIVE && row.status() != SubscriptionStatus.PAST_DUE)) {
				throw ProblemException.conflict("Você precisa de uma assinatura paga para trocar de plano.");
			}
			Plan current = row.nextPlan() != null ? row.nextPlan() : row.plan();
			if (plan == current) {
				return subscriptions.overview(user);
			}
			try {
				gateway.updateSubscription(row.asaasSubscriptionId(),
					new PaymentGateway.SubscriptionChange(prices.chargeCents(plan), plan.name(), null));
			}
			catch (AsaasException e) {
				throw BillingProblems.of(e);
			}
			// The charge in the pipeline still has the price before this change: both prices are accepted from Asaas.
			Long before = row.chargeCents();
			subscriptions.update(user, s -> s.withChargeCents(prices.chargeCents(plan))
				.withNextPlan(plan == s.plan() ? null : plan, before == null || before == prices.chargeCents(plan) ? s.previousChargeCents() : before));
			return subscriptions.overview(user);
		});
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

	private void requireEnabled() {
		if (!subscriptions.enabled()) {
			throw ProblemException.conflict(BillingProblems.DISABLED);
		}
	}

	private String createCustomer(UserRef user, PaymentInput.Checked input) {
		PaymentGateway.Customer customer = gateway.findOrCreateCustomer(new PaymentGateway.CustomerInput(input.holder().name(), user.email(),
			input.holder().cpfCnpj(), user.id().toString()));
		subscriptions.update(user, s -> s.withCustomer(customer.id()));
		return customer.id();
	}

	/** The subscription being replaced goes first (Asaas deletes its pending charges), so two are never alive at once. */
	private void removeOldSubscription(UserRef user, Subscription row) {
		String previous = row.status() == SubscriptionStatus.CANCELED ? null : row.asaasSubscriptionId();
		if (previous == null) {
			return;
		}
		try {
			gateway.cancelSubscription(previous);
		}
		catch (AsaasException e) {
			if (e.kind() != AsaasException.Kind.HTTP || e.status() != 404) {
				throw e;
			}
		}
		// The old id stays in the history table, so a refund of it still reaches this account.
		subscriptions.update(user, s -> s.withAsaasSubscription(null));
	}

	private boolean isRepeat(Subscription row, Plan plan, PaymentMethod method) {
		return row.asaasSubscriptionId() != null && row.status() == SubscriptionStatus.NONE && row.plan() == plan
				&& row.paymentMethod() == method;
	}

	/** An open charge of the same plan and method exists in Asaas: it is the one to pay (or the card is being decided). */
	private boolean stillWaiting(UserRef user) {
		subscriptions.refreshNow(user);
		return subscriptions.hasOpenPayment(user);
	}

	private void refuseWhenFree(UserRef user) {
		if (subscriptions.hasCourtesy(user)) {
			throw ProblemException.conflict("Seu acesso é gratuito. Não é preciso assinar.");
		}
	}

	/** Card testing brake: a few card attempts per account in a quarter of an hour. */
	private void allowAttempt(UserRef user, PaymentMethod method) {
		if (method == PaymentMethod.CREDIT_CARD && !cardAttempts.tryAcquire(user.id(), clock.instant())) {
			throw ProblemException.coded(HttpStatus.TOO_MANY_REQUESTS, "too_many_attempts",
				"Muitas tentativas com cartão. Aguarde alguns minutos e tente de novo.");
		}
	}

	/**
	 * A card Asaas does not accept is 422 with the reason in Portuguese; the rest of the failures are the usual 503 (the text
	 * of Asaas is only read to choose the reason, and was already stripped of numbers).
	 */
	private ProblemException failure(PaymentMethod method, AsaasException e) {
		if (method != PaymentMethod.CREDIT_CARD || e.kind() != AsaasException.Kind.HTTP || e.status() < 400 || e.status() >= 500) {
			return BillingProblems.of(e);
		}
		String why = String.valueOf(e.getMessage()).toLowerCase(java.util.Locale.ROOT);
		String reason;
		if (why.contains("limite") || why.contains("saldo")) {
			reason = "O cartão não tem limite disponível. Use outro cartão.";
		}
		else if (why.contains("autoriz") || why.contains("recus") || why.contains("negad")) {
			reason = "O cartão não foi autorizado. Confira os dados ou use outro cartão.";
		}
		else if (why.contains("inv") || why.contains("expir") || why.contains("venc") || why.contains("cart")) {
			reason = "Os dados do cartão não conferem. Confira número, validade e código.";
		}
		else {
			reason = "Não foi possível processar o cartão. Confira os dados ou use outro cartão.";
		}
		log.warn("Billing: card refused ({})", e.codes());
		return ProblemException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "card_refused", reason);
	}

	/** One request at a time per account on this instance: a double click waits and then finds what the first one did. */
	private <T> T serialized(UserRef user, java.util.function.Supplier<T> work) {
		java.util.concurrent.locks.Lock lock = locks[Math.floorMod(user.id().hashCode(), locks.length)];
		lock.lock();
		try {
			return work.get();
		}
		finally {
			lock.unlock();
		}
	}

}
