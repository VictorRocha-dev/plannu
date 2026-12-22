package com.yelvo.plannu.billing.internal.services;

import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway;
import com.yelvo.plannu.billing.internal.repositories.CancellationFeedbackRepository;
import com.yelvo.plannu.billing.internal.repositories.RetainedBillingRepository;
import com.yelvo.plannu.identity.AccountDeletionStep;
import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.identity.WorkspaceDataEraser;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Service;

/**
 * What billing does when a person deletes the account: stops the subscription in Asaas at once (no new charge), and at the end
 * keeps the records the law requires without the person's name, e-mail or any link to the account, and deletes the rest.
 * The two calls to Asaas follow the same rules as the "Cancelar" button (no call inside a transaction, a subscription Asaas no
 * longer knows is fine) but never fail because there is nothing to cancel: a person with no subscription can delete the account.
 */
@Service
@Order(80)
class AccountBilling implements AccountDeletionStep, WorkspaceDataEraser {

	/** Tax records are kept for the five years the Receita Federal can still ask for them (CTN arts. 173 and 195). */
	static final int RETAIN_YEARS = 5;

	private final SubscriptionService subscriptions;
	private final PaymentGateway gateway;
	private final RetainedBillingRepository retained;
	private final CancellationFeedbackRepository feedback;
	private final Clock clock;

	AccountBilling(SubscriptionService subscriptions, PaymentGateway gateway, RetainedBillingRepository retained,
			CancellationFeedbackRepository feedback, Clock clock) {
		this.subscriptions = subscriptions;
		this.gateway = gateway;
		this.retained = retained;
		this.feedback = feedback;
		this.clock = clock;
	}

	/** Removes the subscription in Asaas and marks it canceled here: the paid period stays valid, nothing renews. */
	@Override
	public void stopOutsideActivity(UserRef user) {
		if (!subscriptions.enabled()) {
			return;
		}
		Subscription row = subscriptions.load(user).orElse(null);
		if (row == null || row.status() == SubscriptionStatus.COMP) {
			return;
		}
		try {
			// By the stored id, whatever the status says, and then whatever else Asaas has under the account's reference: after
			// this nothing of the account may charge again.
			if (row.asaasSubscriptionId() != null) {
				remove(row.asaasSubscriptionId());
			}
			// Someone who never reached Asaas (no customer, no subscription) has nothing there to list.
			for (PaymentGateway.ExistingSubscription found : row.asaasCustomerId() == null && row.asaasSubscriptionId() == null
					? List.<PaymentGateway.ExistingSubscription>of()
					: gateway.findSubscriptions(user.id().toString())) {
				remove(found.id());
			}
		}
		catch (AsaasException e) {
			throw BillingProblems.of(e);
		}
		if (row.asaasSubscriptionId() != null) {
			subscriptions.update(user, s -> s.withStatus(SubscriptionStatus.CANCELED).withAsaasSubscription(null));
		}
	}

	private void remove(String id) {
		try {
			gateway.cancelSubscription(id);
		}
		catch (AsaasException e) {
			// Already removed in Asaas (for example in its panel): only the local state is left to update.
			if (e.kind() != AsaasException.Kind.HTTP || e.status() != 404) {
				throw e;
			}
		}
	}

	@Override
	public void closeRecords(UserRef user) {
		subscriptions.inAccount(user, () -> {
			retained.retainAndDelete(user.personalWorkspaceId(), retainUntil());
			return null;
		});
		subscriptions.invalidate(user.id());
	}

	@Override
	public Collection<String> tables() {
		return List.of("cancellation_feedback", "subscription_asaas_ids", "subscriptions");
	}

	/** Whatever closeRecords left (nothing, unless a subscription was made after it ran). Runs in the transaction of the workspace. */
	@Override
	public void erase(UUID workspaceId) {
		feedback.deleteAll(workspaceId);
		retained.retainAndDelete(workspaceId, retainUntil());
	}

	private LocalDate retainUntil() {
		return LocalDate.now(clock).plusYears(RETAIN_YEARS);
	}

}
