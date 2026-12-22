package com.yelvo.plannu.billing.internal.services;

import com.yelvo.plannu.billing.Courtesy;
import com.yelvo.plannu.billing.PlanPrices;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.config.BillingProperties;
import com.yelvo.plannu.billing.internal.dto.BillingResponse;
import com.yelvo.plannu.billing.internal.dto.PendingPaymentResponse;
import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import com.yelvo.plannu.billing.internal.repositories.SubscriptionRepository;
import com.yelvo.plannu.billing.internal.rules.Access;
import com.yelvo.plannu.billing.internal.rules.AccessRules;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import com.yelvo.plannu.billing.internal.repositories.CourtesyRepository;
import com.yelvo.plannu.billing.internal.rules.Emails;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway;
import com.yelvo.plannu.billing.internal.rules.AsaasEvent;
import com.yelvo.plannu.billing.internal.rules.BillingDates;
import com.yelvo.plannu.billing.internal.rules.WebhookRules;
import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.identity.WorkspaceScope;
import com.yelvo.plannu.shared.security.RealmRoles;
import java.time.Clock;
import java.time.Duration;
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
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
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
	private static final Duration PAYING_PAUSE = Duration.ofSeconds(60);
	private static final Set<String> PAID = Set.of("RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH");

	private record Cached(Subscription subscription, Instant loadedAt) {
	}

	private record CachedGrant(String email, CourtesyRepository.Active active, Instant loadedAt) {
	}

	private final SubscriptionRepository subscriptions;
	private final WorkspaceScope scope;
	private final TransactionTemplate transactions;
	private final BillingProperties properties;
	private final PlanPrices prices;
	private final PaymentGateway gateway;
	private final ConcurrentHashMap<UUID, Instant> lastStatusCheck = new ConcurrentHashMap<>();
	private final ConcurrentHashMap<UUID, PaymentGateway.Payment> openPayment = new ConcurrentHashMap<>();
	private final PendingPayments pendingPayments;
	/** Real time, not the Clock bean of the app: a test that moves "today" far ahead must not make every subscription lapse. */
	private final Clock clock = Clock.system(BillingDates.BRASILIA);
	private final ConcurrentHashMap<UUID, Cached> cache = new ConcurrentHashMap<>();
	private final ConcurrentHashMap<UUID, CachedGrant> grantCache = new ConcurrentHashMap<>();
	private final ConcurrentHashMap<UUID, Instant> ownerMarked = new ConcurrentHashMap<>();
	private final CourtesyRepository courtesy;

	SubscriptionService(SubscriptionRepository subscriptions, WorkspaceScope scope, PlatformTransactionManager txManager,
			BillingProperties properties, PlanPrices prices, PaymentGateway gateway, CourtesyRepository courtesy, PendingPayments pendingPayments) {
		this.pendingPayments = pendingPayments;
		this.courtesy = courtesy;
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

	/** What the account may do now: full for a courtesy, else by the subscription; read only when it has none at all. */
	public Access accessOf(UserRef user) {
		Optional<Courtesy> courtesy = courtesyOf(user).map(Granted::reason);
		if (courtesy.isPresent()) {
			return Access.FULL;
		}
		return AccessRules.accessOf(cached(user).orElse(null), clock.instant());
	}

	/** Asaas has an open charge for the account (seen at the last look). */
	boolean hasOpenPayment(UserRef user) {
		return openPayment.containsKey(user.id());
	}

	/** The open charge is a Pix whose code no longer works, even after asking Asaas for the current one. */
	boolean openPixExpired(UserRef user, Subscription row) {
		PendingPaymentResponse pending = pendingOf(user, row);
		return pending != null && PendingPayments.expired(pending.pix(), clock.instant());
	}

	boolean hasCourtesy(UserRef user) {
		return courtesyOf(user).isPresent();
	}

	/** Why the caller has full access for free, and until when (null: no end). Decided per request, never stored. */
	record Granted(Courtesy reason, LocalDate endsOn) {
	}

	/**
	 * The owner (realm role in a plannu-web token) never pays. Others only through the VERIFIED e-mail of the token: an address
	 * the person has not proven is never matched against a grant or the configuration list. The grant lookup is cached with the
	 * subscription ({@code accessCacheTtl}); a change in the panel clears the cache.
	 */
	Optional<Granted> courtesyOf(UserRef user) {
		if (!properties.enabled()) {
			return Optional.empty();
		}
		Authentication auth = SecurityContextHolder.getContext().getAuthentication();
		if (RealmRoles.isOwner(auth)) {
			rememberOwner(user);
			return Optional.of(new Granted(Courtesy.OWNER, null));
		}
		String email = verifiedEmail(auth);
		if (email == null) {
			return Optional.empty();
		}
		Instant now = clock.instant();
		CachedGrant hit = grantCache.get(user.id());
		if (hit == null || !hit.email().equals(email) || !now.isBefore(hit.loadedAt().plus(properties.accessCacheTtl()))) {
			Optional<CourtesyRepository.Active> found = courtesy.activeFor(email);
			if (grantCache.size() >= MAX_CACHED) {
				grantCache.clear();
			}
			hit = new CachedGrant(email, found.orElse(null), now);
			grantCache.put(user.id(), hit);
		}
		if (hit.active() != null) {
			return Optional.of(new Granted(Courtesy.GRANTED, hit.active().endsOn()));
		}
		return properties.isCourtesy(email) ? Optional.of(new Granted(Courtesy.CONFIGURATION, null)) : Optional.empty();
	}

	private static String verifiedEmail(Authentication auth) {
		if (auth instanceof JwtAuthenticationToken token && Boolean.TRUE.equals(token.getToken().getClaimAsBoolean("email_verified"))) {
			return Emails.normalize(token.getToken().getClaimAsString("email"));
		}
		return null;
	}

	/** Once an hour at most per account, so the admin list can tell the owner's account apart. */
	private void rememberOwner(UserRef user) {
		Instant now = clock.instant();
		Instant last = ownerMarked.get(user.id());
		if (last == null || now.isAfter(last.plus(Duration.ofHours(1)))) {
			ownerMarked.put(user.id(), now);
			inAccount(user, () -> {
				subscriptions.markOwner(user.id());
				return null;
			});
		}
	}

	/** The subscription of the account, loaded fresh. */
	Optional<Subscription> load(UserRef user) {
		return inAccount(user, () -> {
			return subscriptions.findByUser(user.id());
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
		openPayment.remove(user.id());
		return saved;
	}

	/** Forgets the cached subscription of the account (after a webhook, a subscription, a cancellation). */
	public void invalidate(UUID userId) {
		cache.remove(userId);
	}

	/** Forgets every cached subscription and grant (after a grant is made or revoked: it can be anyone's). */
	public void invalidateAll() {
		cache.clear();
		grantCache.clear();
	}

	/** The overview of the Assinatura screen; ported from overviewOf in web/src/server/billing/service.ts. */
	public BillingResponse overview(UserRef user) {
		List<BillingResponse.PlanOption> plans = BillingResponse.PlanOption.offered(prices);
		if (!properties.enabled()) {
			return new BillingResponse(false, null, Access.FULL, null, null, null, null, null, null, null, null, false, false, false, plans, null);
		}
		Optional<Granted> free = courtesyOf(user);
		if (free.isPresent()) {
			// Free access, whatever the stored subscription says (it is kept: a paid one comes back when the courtesy ends).
			return new BillingResponse(true, SubscriptionStatus.COMP, Access.FULL, free.get().reason(), free.get().endsOn(), null, null, null,
				null, null, null, false, false, false, plans, null);
		}
		Optional<Subscription> found = load(user);
		if (found.isPresent() && pollable(found.get())) {
			found = Optional.of(refreshFromAsaas(user, found.get(), false));
		}
		if (found.isEmpty()) {
			return new BillingResponse(true, null, Access.READ_ONLY, null, null, null, null, null, null, null, null, false, false, false, plans, null);
		}
		Subscription row = found.get();
		Instant now = clock.instant();
		SubscriptionStatus status = row.status();
		// A live subscription is the stored id, whatever the status: a canceled account that subscribed again has one again.
		boolean subscribed = row.asaasSubscriptionId() != null && status != SubscriptionStatus.EXPIRED && status != SubscriptionStatus.COMP;
		LocalDate nextDate = switch (status) {
			case ACTIVE, PAST_DUE -> row.currentPeriodEnd();
			default -> null;
		};
		// What the next charge costs: the plan that starts then, when a change was asked for.
		Plan nextCharged = row.nextPlan() != null ? row.nextPlan() : row.plan();
		BillingResponse.NextCharge next = subscribed && nextCharged != null && nextDate != null && prices.offered(nextCharged)
				? new BillingResponse.NextCharge(nextDate, prices.chargeCents(nextCharged)) : null;
		PendingPaymentResponse pending = subscribed ? pendingOf(user, row) : null;
		BillingResponse.Card card = row.cardLast4() == null ? null : new BillingResponse.Card(row.cardBrand(), row.cardLast4());
		return new BillingResponse(true, status, AccessRules.accessOf(row, now), null, null, row.plan(), row.paymentMethod(), card,
			row.currentPeriodEnd(), next, row.nextPlan(), row.asaasCustomerId() != null, subscribed, waitingForPayment(row), plans, pending);
	}

	private PendingPaymentResponse pendingOf(UserRef user, Subscription row) {
		PaymentGateway.Payment open = openPayment.get(user.id());
		return open == null ? null : pendingPayments.view(row, open).orElse(null);
	}

	/** A subscription exists in Asaas and no payment of it made the account active yet (or a late one is expected). */
	private static boolean waitingForPayment(Subscription row) {
		return row.asaasSubscriptionId() != null
				&& (row.status() == SubscriptionStatus.NONE || row.status() == SubscriptionStatus.PAST_DUE
						|| row.status() == SubscriptionStatus.CANCELED);
	}

	/** Worth asking Asaas about: waiting for a payment, or paying (to show the next charge before it is due). */
	private static boolean pollable(Subscription row) {
		return waitingForPayment(row) || row.asaasSubscriptionId() != null && row.status() == SubscriptionStatus.ACTIVE;
	}

	/** Asks Asaas right away (after subscribing or changing how to pay), whatever the pause between questions. */
	Subscription refreshNow(UserRef user) {
		Subscription row = load(user).orElseThrow(() -> new IllegalStateException("Subscription not found for the user"));
		return row.asaasSubscriptionId() == null ? row : refreshFromAsaas(user, row, true);
	}

	/**
	 * Asks Asaas whether the subscription was paid, at most once per {@code statusCheckInterval} per account (once a minute
	 * for an account that is already paying), applies the payments as the webhook would, and remembers the open charge so the
	 * screen can show it. The page that follows the payment works locally and when a webhook is late. Asaas being down
	 * changes nothing: the stored state is answered.
	 */
	private Subscription refreshFromAsaas(UserRef user, Subscription row, boolean force) {
		Instant now = clock.instant();
		Duration pause = row.status() == SubscriptionStatus.ACTIVE && properties.statusCheckInterval().compareTo(PAYING_PAUSE) < 0
				? PAYING_PAUSE : properties.statusCheckInterval();
		Instant last = lastStatusCheck.get(user.id());
		if (!force && last != null && now.isBefore(last.plus(pause))) {
			return row;
		}
		if (lastStatusCheck.size() >= MAX_CACHED) {
			lastStatusCheck.clear();
			openPayment.clear();
		}
		lastStatusCheck.put(user.id(), now);
		try {
			LocalDate today = LocalDate.now(clock);
			List<PaymentGateway.Payment> payments = gateway.listSubscriptionPayments(row.asaasSubscriptionId());
			List<AsaasEvent> paid = payments.stream().filter(p -> !p.deleted() && PAID.contains(p.status()))
				.sorted(java.util.Comparator.comparing(PaymentGateway.Payment::dueDate, java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder())))
				.map(p -> new AsaasEvent("poll-" + p.id(), "PAYMENT_RECEIVED", row.asaasSubscriptionId(), row.asaasCustomerId(), p.cents(), p.dueDate()))
				.toList();
			Subscription result = row;
			if (!paid.isEmpty()) {
				result = update(user, current -> {
					Subscription next = current;
					for (AsaasEvent event : paid) {
						Optional<Subscription> moved = WebhookRules.transition(next, event, today, true, prices);
						// Only a payment that carries the paid period forward counts: an old one already behind us (a refunded
						// account's other months) must not bring the access back.
						if (moved.isPresent() && (next.currentPeriodEnd() == null || moved.get().currentPeriodEnd().isAfter(next.currentPeriodEnd()))) {
							next = moved.get();
						}
					}
					return next;
				});
			}
			PaymentGateway.Payment open = PendingPayments.openOf(payments).orElse(null);
			if (open == null) {
				openPayment.remove(user.id());
			}
			else {
				openPayment.put(user.id(), open);
			}
			return result;
		}
		catch (AsaasException e) {
			log.warn("Billing: could not ask Asaas about the payment ({} {})", e.kind(), e.status());
		}
		return row;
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

	/** Runs the work in a transaction scoped to the account's personal workspace (not the workspace of the request). */
	<T> T inAccount(UserRef user, Supplier<T> work) {
		return scope.callIn(user.personalWorkspaceId(), () -> transactions.execute(status -> work.get()));
	}

}
