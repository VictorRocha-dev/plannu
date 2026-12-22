package com.yelvo.plannu.billing.internal.services;

import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.PlanPrices;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.config.BillingProperties;
import com.yelvo.plannu.billing.internal.dto.BillingResponse;
import com.yelvo.plannu.billing.internal.dto.CancelRequest;
import com.yelvo.plannu.billing.internal.dto.PaymentHistoryResponse;
import com.yelvo.plannu.billing.internal.dto.PaymentMethodRequest;
import com.yelvo.plannu.billing.internal.dto.SubscribeRequest;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway;
import com.yelvo.plannu.billing.internal.repositories.CancellationFeedbackRepository;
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
import org.springframework.dao.DataAccessException;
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

	private static final java.time.Duration WINDOW = java.time.Duration.ofMinutes(15);

	private final SubscriptionService subscriptions;
	private final PaymentGateway gateway;
	private final PlanPrices prices;
	private final CancellationFeedbackRepository feedback;
	/** Brakes on trying cards through the server (card testing): per account, per buyer address and in total. */
	private final AttemptLimiter cardPerAccount;
	private final AttemptLimiter cardPerAddress;
	private final AttemptLimiter cardInTotal;
	/** Pix and boleto create and remove subscriptions in Asaas too: a looser limit per account. */
	private final AttemptLimiter otherPerAccount;
	/** The accounts with a payment request running on this instance: a second one is refused instead of waiting or repeating. */
	private final java.util.Set<java.util.UUID> inFlight = java.util.concurrent.ConcurrentHashMap.newKeySet();
	private final Clock clock = Clock.system(BillingDates.BRASILIA);

	CheckoutService(SubscriptionService subscriptions, PaymentGateway gateway, PlanPrices prices, BillingProperties properties,
			CancellationFeedbackRepository feedback) {
		this.feedback = feedback;
		this.subscriptions = subscriptions;
		this.gateway = gateway;
		this.prices = prices;
		BillingProperties.Limits limits = properties.limits();
		this.cardPerAccount = new AttemptLimiter(limits.cardPerAccount(), WINDOW);
		this.cardPerAddress = new AttemptLimiter(limits.cardPerAddress(), WINDOW);
		this.cardInTotal = new AttemptLimiter(limits.cardInTotal(), WINDOW);
		this.otherPerAccount = new AttemptLimiter(limits.otherPerAccount(), WINDOW);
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
		return once(user, () -> doSubscribe(user, request, remoteIp));
	}

	private BillingResponse doSubscribe(UserRef user, SubscribeRequest request, String remoteIp) {
		Plan plan = request.plan();
		if (!prices.offered(plan)) {
			throw ProblemException.invalid("plan", "Esse plano não está disponível.");
		}
		{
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
			allowAttempt(user, request.method(), remoteIp);
			try {
				String customer = row.asaasCustomerId() != null ? row.asaasCustomerId() : createCustomer(user, input);
				// The stored subscription goes first, whatever the status says: it is the id that decides what is alive.
				removeOldSubscription(user, row);
				LocalDate today = LocalDate.now(clock);
				LocalDate paidEnd = row.status() == SubscriptionStatus.CANCELED ? row.currentPeriodEnd() : null;
				LocalDate startsOn = BillingDates.laterDay(today, paidEnd);
				PaymentGateway.SubscriptionInput wanted = new PaymentGateway.SubscriptionInput(customer,
					request.method(), prices.chargeCents(plan), plan.name(), startsOn, "Plannu " + plan.label().toLowerCase(),
					user.id().toString(), input.card(), input.card() == null ? null : input.holder(), input.card() == null ? null : remoteIp);
				// A subscription Asaas has and we lost track of (a creation whose answer never came) is taken back, not repeated.
				PaymentGateway.GatewaySubscription created = reconcile(wanted).orElseGet(() -> createOrRecover(wanted));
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
		}
	}

	/**
	 * Changes how the account pays from the next charge on: Pix or boleto, or a new card (also to swap the card). A charge that
	 * is already open keeps its type. An account that has not paid yet is subscribed again with the new method.
	 */
	public BillingResponse changePaymentMethod(UserRef user, PaymentMethodRequest request, String remoteIp) {
		requireEnabled();
		return once(user, () -> {
			Subscription row = subscriptions.load(user).orElseThrow(() -> ProblemException.notFound("Assinatura não encontrada. Entre de novo."));
			if (row.asaasSubscriptionId() == null || row.status() == SubscriptionStatus.EXPIRED || row.status() == SubscriptionStatus.COMP) {
				throw ProblemException.conflict("Você ainda não tem uma assinatura. Assine para escolher como pagar.");
			}
			if (row.status() == SubscriptionStatus.NONE || row.status() == SubscriptionStatus.CANCELED) {
				// Nothing is paid for now: switching the method replaces the pending charge.
				return doSubscribe(user, new SubscribeRequest(row.plan() == null ? Plan.MONTHLY : row.plan(), request.method(),
					request.holder(), request.card()), remoteIp);
			}
			PaymentInput.Checked input = PaymentInput.check(request.method(), request.holder(), request.card(), false, user.email(),
				YearMonth.now(clock));
			allowAttempt(user, request.method(), remoteIp);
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
		return once(user, () -> {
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

	/**
	 * Removes the subscription in Asaas (no new charges); the paid period stays usable until its end. What the person had to say is
	 * kept only after the cancellation is done, and never gets in its way.
	 */
	public BillingResponse cancel(UserRef user, CancelRequest said) {
		requireEnabled();
		Subscription row = subscriptions.load(user).orElse(null);
		// What can be canceled is decided by the stored subscription id, not by the status: a canceled account that subscribed
		// again has a live subscription again.
		if (row == null || row.asaasSubscriptionId() == null || row.status() == SubscriptionStatus.COMP) {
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
		if (said.saysSomething()) {
			keep(user, row.plan(), said);
		}
		return subscriptions.overview(user);
	}

	private void keep(UserRef user, Plan plan, CancelRequest said) {
		try {
			subscriptions.inAccount(user, () -> {
				feedback.add(user.personalWorkspaceId(), plan, said.reason(), said.comment());
				return null;
			});
		}
		catch (DataAccessException e) {
			// The subscription is already canceled: losing the comment must not look like the cancellation failed.
			log.warn("Billing: the feedback of a cancellation was not saved ({})", e.getClass().getSimpleName());
		}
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
		String previous = row.asaasSubscriptionId();
		if (previous == null) {
			return;
		}
		removeInAsaas(previous);
		// The old id stays in the history table, so a refund of it still reaches this account.
		subscriptions.update(user, s -> s.withAsaasSubscription(null));
	}

	private boolean isRepeat(Subscription row, Plan plan, PaymentMethod method) {
		return row.asaasSubscriptionId() != null && (row.status() == SubscriptionStatus.NONE || row.status() == SubscriptionStatus.CANCELED)
				&& row.plan() == plan && row.paymentMethod() == method;
	}

	/**
	 * An open charge of the same plan and method exists in Asaas: it is the one to pay (or the card is being decided). Not when its
	 * Pix code has expired and Asaas has no newer one for it: then the charge is replaced.
	 */
	private boolean stillWaiting(UserRef user) {
		Subscription row = subscriptions.refreshNow(user);
		return subscriptions.hasOpenPayment(user) && !subscriptions.openPixExpired(user, row);
	}

	private void refuseWhenFree(UserRef user) {
		if (subscriptions.hasCourtesy(user)) {
			throw ProblemException.conflict("Seu acesso é gratuito. Não é preciso assinar.");
		}
	}

	/** Brakes on the attempts: cards per account, per buyer address and in total; Pix and boleto per account. */
	private void allowAttempt(UserRef user, PaymentMethod method, String remoteIp) {
		java.time.Instant now = clock.instant();
		String account = user.id().toString();
		if (method == PaymentMethod.CREDIT_CARD) {
			boolean allowed = cardPerAccount.tryAcquire(account, now)
					& cardPerAddress.tryAcquire(remoteIp == null ? "unknown" : remoteIp, now) & cardInTotal.tryAcquire("all", now);
			if (!allowed) {
				throw ProblemException.coded(HttpStatus.TOO_MANY_REQUESTS, "too_many_attempts",
					"Muitas tentativas com cartão. Aguarde alguns minutos e tente de novo.");
			}
		}
		else if (!otherPerAccount.tryAcquire(account, now)) {
			throw ProblemException.coded(HttpStatus.TOO_MANY_REQUESTS, "too_many_attempts",
				"Muitas tentativas. Aguarde alguns minutos e tente de novo.");
		}
	}

	/**
	 * Takes back what Asaas already has for the account: a live subscription that is the one asked for (same value, cycle and
	 * type, and the same card) is kept, any other is removed. Empty when there is nothing to keep.
	 */
	private java.util.Optional<PaymentGateway.GatewaySubscription> reconcile(PaymentGateway.SubscriptionInput wanted) {
		java.util.List<PaymentGateway.ExistingSubscription> alive = gateway.findSubscriptions(wanted.externalReference());
		java.util.Optional<PaymentGateway.GatewaySubscription> kept = java.util.Optional.empty();
		for (PaymentGateway.ExistingSubscription found : alive) {
			boolean same = kept.isEmpty() && found.valueCents() == wanted.valueCents() && found.cycle().equals(wanted.cycle())
					&& found.billingType().equals(wanted.method().name());
			PaymentGateway.GatewaySubscription detail = same ? gateway.getSubscription(found.id()) : null;
			if (same && (wanted.card() == null || detail.card() != null && wanted.card().number().endsWith(detail.card().last4()))) {
				kept = java.util.Optional.of(detail);
				continue;
			}
			removeInAsaas(found.id());
		}
		return kept;
	}

	/**
	 * Creates the subscription. When the answer is lost (a timeout, a broken connection) the request may have gone through:
	 * Asaas is asked for what it has before anything is repeated, and the person is told to wait when it cannot be confirmed.
	 */
	private PaymentGateway.GatewaySubscription createOrRecover(PaymentGateway.SubscriptionInput wanted) {
		try {
			return gateway.createSubscription(wanted);
		}
		catch (AsaasException e) {
			if (e.kind() != AsaasException.Kind.TIMEOUT && e.kind() != AsaasException.Kind.NETWORK) {
				throw e;
			}
			log.warn("Billing: the answer to a subscription was lost ({}); asking Asaas what it has", e.kind());
			try {
				java.util.Optional<PaymentGateway.GatewaySubscription> found = reconcile(wanted);
				if (found.isPresent()) {
					return found.get();
				}
			}
			catch (AsaasException again) {
				log.warn("Billing: could not confirm the subscription ({})", again.kind());
			}
			throw ProblemException.coded(HttpStatus.SERVICE_UNAVAILABLE, "payment_unconfirmed",
				"Não conseguimos confirmar o pagamento. Aguarde um minuto e veja em Assinatura antes de tentar de novo.");
		}
	}

	private void removeInAsaas(String id) {
		try {
			gateway.cancelSubscription(id);
		}
		catch (AsaasException e) {
			if (e.kind() != AsaasException.Kind.HTTP || e.status() != 404) {
				throw e;
			}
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

	/**
	 * One payment request at a time per account on this instance, with nothing held while Asaas answers (a card can take a
	 * minute): the second request is refused at once, and the person sees what the first one did on the next look.
	 */
	private <T> T once(UserRef user, java.util.function.Supplier<T> work) {
		if (!inFlight.add(user.id())) {
			throw ProblemException.coded(HttpStatus.CONFLICT, "payment_in_progress", "Já estamos processando o seu pedido. Aguarde alguns segundos.");
		}
		try {
			return work.get();
		}
		finally {
			inFlight.remove(user.id());
		}
	}

}
