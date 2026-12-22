package com.yelvo.plannu.billing.internal.services;

import com.yelvo.plannu.billing.PlanPrices;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.config.BillingProperties;
import com.yelvo.plannu.billing.internal.dto.BillingResponse;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import com.yelvo.plannu.billing.internal.repositories.SubscriptionRepository;
import com.yelvo.plannu.billing.internal.rules.Access;
import com.yelvo.plannu.billing.internal.rules.AccessRules;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway;
import com.yelvo.plannu.billing.internal.rules.AsaasEvent;
import com.yelvo.plannu.billing.internal.rules.BillingDates;
import com.yelvo.plannu.billing.internal.rules.WebhookRules;
import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.identity.WorkspaceScope;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import java.util.function.UnaryOperator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The subscription of an account and what it allows. It lives in the account's personal workspace, whatever workspace the
 * request names, so every database call here starts its own transaction scoped to that workspace.
 * The write guard asks {@link #accessOf} on every request that changes data: a short in-memory cache keeps that to one
 * indexed read per account every {@code accessCacheTtl}, and a payment, a cancellation or a subscription made through this
 * server clears the entry, so it is right at once.
 */
@Service
public class SubscriptionService {

	private static final Logger log = LoggerFactory.getLogger(SubscriptionService.class);
	private static final int MAX_CACHED = 10_000;
	private static final Set<String> PAID = Set.of("RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH");

	private record Cached(Subscription subscription, Instant loadedAt) {
	}

	private final SubscriptionRepository subscriptions;
	private final WorkspaceScope scope;
	private final TransactionTemplate transactions;
	private final BillingProperties properties;
	private final PlanPrices prices;
	private final PaymentGateway gateway;
	private final ConcurrentHashMap<UUID, Instant> lastStatusCheck = new ConcurrentHashMap<>();
	/** Real time, not the Clock bean of the app: a test that moves "today" far ahead must not make every subscription lapse. */
	private final Clock clock = Clock.system(BillingDates.BRASILIA);
	private final ConcurrentHashMap<UUID, Cached> cache = new ConcurrentHashMap<>();

	SubscriptionService(SubscriptionRepository subscriptions, WorkspaceScope scope, PlatformTransactionManager txManager,
			BillingProperties properties, PlanPrices prices, PaymentGateway gateway) {
		this.subscriptions = subscriptions;
		this.scope = scope;
		this.transactions = new TransactionTemplate(txManager);
		this.properties = properties;
		this.prices = prices;
		this.gateway = gateway;
	}

	public boolean enabled() {
		return properties.enabled();
	}

	/** What the account may do now; read only when it has no subscription at all. */
	public Access accessOf(UserRef user) {
		return AccessRules.accessOf(cached(user).orElse(null), clock.instant());
	}

	/** The subscription of the account, loaded fresh; a courtesy e-mail is made a courtesy here. */
	Optional<Subscription> load(UserRef user) {
		return inAccount(user, () -> {
			Optional<Subscription> found = subscriptions.findByUser(user.id());
			if (found.isPresent() && makesCourtesy(user, found.get())) {
				Subscription comp = found.get().withStatus(SubscriptionStatus.COMP);
				subscriptions.save(comp);
				return Optional.of(comp);
			}
			return found;
		});
	}

	/** Changes the subscription under a row lock and forgets what was cached for the account. */
	Subscription update(UserRef user, UnaryOperator<Subscription> change) {
		Subscription saved = inAccount(user, () -> {
			Subscription current = subscriptions.lockByUser(user.id())
				.orElseThrow(() -> new IllegalStateException("Subscription not found for the user"));
			Subscription next = change.apply(current);
			subscriptions.save(next);
			return next;
		});
		invalidate(user.id());
		return saved;
	}

	/** Forgets the cached subscription of the account (after a webhook, a subscription, a cancellation). */
	public void invalidate(UUID userId) {
		cache.remove(userId);
	}

	/** The overview of the Assinatura screen; ported from overviewOf in web/src/server/billing/service.ts. */
	public BillingResponse overview(UserRef user) {
		List<BillingResponse.PlanOption> plans = BillingResponse.PlanOption.offered(prices);
		if (!properties.enabled()) {
			return new BillingResponse(false, null, Access.FULL, null, null, null, false, false, false, plans);
		}
		Optional<Subscription> found = load(user);
		if (found.isPresent() && waitingForPayment(found.get())) {
			found = refreshFromAsaas(user, found.get());
		}
		if (found.isEmpty()) {
			return new BillingResponse(true, null, Access.READ_ONLY, null, null, null, false, false, false, plans);
		}
		Subscription row = found.get();
		Instant now = clock.instant();
		SubscriptionStatus status = row.status();
		boolean subscribed = row.asaasSubscriptionId() != null && status != SubscriptionStatus.CANCELED
				&& status != SubscriptionStatus.EXPIRED && status != SubscriptionStatus.COMP;
		LocalDate nextDate = switch (status) {
			case ACTIVE, PAST_DUE -> row.currentPeriodEnd();
			default -> null;
		};
		BillingResponse.NextCharge next = subscribed && row.plan() != null && nextDate != null && prices.offered(row.plan())
				? new BillingResponse.NextCharge(nextDate, prices.chargeCents(row.plan())) : null;
		return new BillingResponse(true, status, AccessRules.accessOf(row, now), row.plan(), row.currentPeriodEnd(), next,
			row.asaasCustomerId() != null, subscribed, waitingForPayment(row), plans);
	}

	/** A subscription exists in Asaas and no payment of it made the account active yet (or a late one is expected). */
	private static boolean waitingForPayment(Subscription row) {
		return row.asaasSubscriptionId() != null
				&& (row.status() == SubscriptionStatus.NONE || row.status() == SubscriptionStatus.PAST_DUE);
	}

	/**
	 * Asks Asaas whether the waiting subscription was paid, at most once per {@code statusCheckInterval} per account, and
	 * applies the payment as the webhook would. The page that follows the payment works locally and when a webhook is late.
	 * Asaas being down changes nothing: the stored state is answered.
	 */
	private Optional<Subscription> refreshFromAsaas(UserRef user, Subscription row) {
		Instant now = clock.instant();
		Instant last = lastStatusCheck.get(user.id());
		if (last != null && now.isBefore(last.plus(properties.statusCheckInterval()))) {
			return Optional.of(row);
		}
		if (lastStatusCheck.size() >= MAX_CACHED) {
			lastStatusCheck.clear();
		}
		lastStatusCheck.put(user.id(), now);
		try {
			LocalDate today = LocalDate.now(clock);
			for (PaymentGateway.Payment payment : gateway.listSubscriptionPayments(row.asaasSubscriptionId())) {
				if (payment.deleted() || !PAID.contains(payment.status())) {
					continue;
				}
				AsaasEvent event = new AsaasEvent("poll-" + payment.id(), "PAYMENT_RECEIVED", row.asaasSubscriptionId(),
					row.asaasCustomerId(), payment.cents(), payment.dueDate());
				Subscription paid = update(user, s -> WebhookRules.transition(s, event, today, true, prices).orElse(s));
				return Optional.of(paid);
			}
		}
		catch (AsaasException e) {
			log.warn("Billing: could not ask Asaas about the payment ({} {})", e.kind(), e.status());
		}
		return Optional.of(row);
	}

	private Optional<Subscription> cached(UserRef user) {
		Instant now = clock.instant();
		Cached hit = cache.get(user.id());
		if (hit != null && now.isBefore(hit.loadedAt().plus(properties.accessCacheTtl()))) {
			return Optional.ofNullable(hit.subscription());
		}
		Optional<Subscription> loaded = load(user);
		if (cache.size() >= MAX_CACHED) {
			cache.clear();
		}
		cache.put(user.id(), new Cached(loaded.orElse(null), now));
		return loaded;
	}

	private boolean makesCourtesy(UserRef user, Subscription row) {
		return row.status() != SubscriptionStatus.COMP && row.status() != SubscriptionStatus.ACTIVE
				&& properties.isCourtesy(user.email());
	}

	/** Runs the work in a transaction scoped to the account's personal workspace (not the workspace of the request). */
	<T> T inAccount(UserRef user, Supplier<T> work) {
		return scope.callIn(user.personalWorkspaceId(), () -> transactions.execute(status -> work.get()));
	}

}
