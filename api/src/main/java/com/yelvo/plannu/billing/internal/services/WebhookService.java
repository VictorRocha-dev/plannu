package com.yelvo.plannu.billing.internal.services;

import com.yelvo.plannu.billing.PlanPrices;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import com.yelvo.plannu.billing.internal.repositories.BillingEventRepository;
import com.yelvo.plannu.billing.internal.repositories.SubscriptionRepository;
import com.yelvo.plannu.billing.internal.rules.AsaasEvent;
import com.yelvo.plannu.billing.internal.rules.WebhookRules;
import com.yelvo.plannu.identity.WorkspaceScope;
import com.yelvo.plannu.billing.internal.rules.BillingDates;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Applies the Asaas events (delivered at least once, so the event id is the idempotency key). Port of processEvent in
 * web/src/server/billing/webhook.ts. The event and its effect are one transaction: when applying fails nothing is kept,
 * so the redelivery is handled again. The subscription is found through every Asaas id the account ever had, so a refund or
 * chargeback of a replaced or canceled subscription still reaches it.
 */
@Service
public class WebhookService {

	private static final Logger log = LoggerFactory.getLogger(WebhookService.class);

	public enum Outcome {
		APPLIED, IGNORED, DUPLICATE
	}

	private record Result(Outcome outcome, UUID userId) {
	}

	private final SubscriptionRepository subscriptions;
	private final BillingEventRepository events;
	private final SubscriptionService access;
	private final WorkspaceScope scope;
	private final TransactionTemplate transactions;
	private final PlanPrices prices;
	private final ObjectMapper json;
	/** Real time, not the Clock bean of the app: a test that moves "today" far ahead must not make every subscription lapse. */
	private final Clock clock = Clock.system(BillingDates.BRASILIA);

	WebhookService(SubscriptionRepository subscriptions, BillingEventRepository events, SubscriptionService access,
			WorkspaceScope scope, PlatformTransactionManager txManager, PlanPrices prices, ObjectMapper json) {
		this.subscriptions = subscriptions;
		this.events = events;
		this.access = access;
		this.scope = scope;
		this.transactions = new TransactionTemplate(txManager);
		this.prices = prices;
		this.json = json;
	}

	/** Stores the event once and applies it. */
	public Outcome handle(AsaasEvent event, JsonNode body) {
		Optional<UUID> known = event.subscriptionId() == null ? Optional.empty()
				: subscriptions.workspaceOfAsaasSubscription(event.subscriptionId());
		// A subscription we do not know, but with the reference we gave Asaas: it was created and the answer never reached us.
		boolean attachIt = known.isEmpty() && event.subscriptionId() != null && ownerByReference(event.externalReference()).isPresent();
		Optional<UUID> workspace = known.isPresent() || !attachIt ? known : ownerByReference(event.externalReference());
		Result result;
		if (workspace.isPresent()) {
			String payload = WebhookRules.storedPayload(body);
			result = scope.callIn(workspace.get(), () -> transactions.execute(status -> apply(event, payload, workspace.get(), attachIt)));
		}
		else {
			// Not about anyone we know: keep only enough to recognise a redelivery, never what the sender put in the body.
			String payload = json.createObjectNode().put("id", event.id()).put("event", event.type()).toString();
			result = transactions.execute(status -> new Result(events.record(event.id(), event.type(), payload) ? Outcome.IGNORED : Outcome.DUPLICATE, null));
		}
		if (result.userId() != null) {
			access.invalidate(result.userId());
		}
		return result.outcome();
	}

	private Optional<UUID> ownerByReference(String reference) {
		try {
			return reference == null ? Optional.empty() : subscriptions.workspaceOfUser(UUID.fromString(reference));
		}
		catch (IllegalArgumentException notOurs) {
			return Optional.empty();
		}
	}

	private Result apply(AsaasEvent event, String payload, UUID workspaceId, boolean attach) {
		if (!events.record(event.id(), event.type(), payload)) {
			return new Result(Outcome.DUPLICATE, null);
		}
		Optional<Subscription> locked = subscriptions.lockByWorkspace(workspaceId);
		// Courtesy accounts are never changed by Asaas.
		if (locked.isEmpty() || locked.get().status() == SubscriptionStatus.COMP) {
			return new Result(Outcome.IGNORED, null);
		}
		Subscription row = locked.get();
		if (attach) {
			if (row.asaasSubscriptionId() != null) {
				// The account has a subscription already: this one is a leftover, and the next subscribe removes it.
				log.warn("Billing webhook: event {} is about an unknown subscription of an account that has another; ignored", event.id());
				return new Result(Outcome.IGNORED, null);
			}
			row = row.withAsaasSubscription(event.subscriptionId());
			subscriptions.save(row);
		}
		boolean current = event.subscriptionId().equals(row.asaasSubscriptionId());
		if (!WebhookRules.consistent(row, event, current)) {
			log.warn("Billing webhook: event {} ({}) does not match the customer or the amount of the subscription; ignored", event.id(), event.type());
			return new Result(Outcome.IGNORED, null);
		}
		Optional<Subscription> next = WebhookRules.transition(row, event, LocalDate.now(clock), current, prices);
		if (next.isEmpty()) {
			return new Result(Outcome.IGNORED, null);
		}
		subscriptions.save(next.get());
		return new Result(Outcome.APPLIED, row.userId());
	}

}
