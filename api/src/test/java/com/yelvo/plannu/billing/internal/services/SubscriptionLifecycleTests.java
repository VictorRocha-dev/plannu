package com.yelvo.plannu.billing.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import com.yelvo.plannu.billing.internal.PaymentBodies;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.TestPropertySource;

/**
 * What is alive at Asaas is decided by the stored subscription id, never by the status: cancel, refund, replace, delete the
 * account, or lose the answer of a creation, and exactly one subscription (or none) is left charging.
 */
@TestPropertySource(properties = "plannu.billing.status-check-interval=0s")
class SubscriptionLifecycleTests extends BillingTestBase {

	@Test
	void cancelThenSubscribeTwiceLeavesExactlyOneAlive() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk());
		assertThat(asaas.alive()).isEmpty();
		assertThat(subscriptionOf(api).status()).isEqualTo(SubscriptionStatus.CANCELED);

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.boleto()).andExpect(status().isOk());
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());

		assertThat(asaas.alive()).hasSize(1).containsExactly(subscriptionOf(api).asaasSubscriptionId());
	}

	@Test
	void aCanceledAccountThatSubscribedAgainSeesItsPendingPixAndCanCancelIt() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk());

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("CANCELED")).andExpect(jsonPath("$.canCancel").value(true))
			.andExpect(jsonPath("$.pendingPayment.pix.copyPaste").exists());
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.canCancel").value(true))
			.andExpect(jsonPath("$.pendingPayment.method").value("PIX"));
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk()).andExpect(jsonPath("$.canCancel").value(false));

		assertThat(asaas.alive()).isEmpty();
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isConflict());
	}

	@Test
	void aRefundedAccountThatSubscribesAgainDoesNotLeaveTheOldSubscriptionAlive() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(PaymentBodies.CARD_NUMBER)).andExpect(status().isOk());
		String first = subscriptionOf(api).asaasSubscriptionId();
		asaas.setStatus(first, "REFUNDED");
		event(uid(), "PAYMENT_REFUNDED", first, 1990L, java.time.LocalDate.now().toString()).andExpect(status().isOk());
		assertThat(subscriptionOf(api).status()).isEqualTo(SubscriptionStatus.CANCELED);
		assertThat(subscriptionOf(api).asaasSubscriptionId()).isEqualTo(first);

		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.canCancel").value(true));
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());

		assertThat(asaas.alive()).hasSize(1).doesNotContain(first);
	}

	@Test
	void pixAndBoletoAttemptsAreLimitedToo() throws Exception {
		ApiTestSupport api = user();
		for (int i = 0; i < 10; i++) {
			api.call(HttpMethod.POST, "/billing/subscribe", i % 2 == 0 ? PaymentBodies.pix() : PaymentBodies.boleto()).andExpect(status().isOk());
		}

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isTooManyRequests())
			.andExpect(jsonPath("$.code").value("too_many_attempts"));
		assertThat(asaas.alive()).hasSize(1);
	}

	@Test
	void aLostAnswerIsFoundAgainInsteadOfChargingTwice() throws Exception {
		ApiTestSupport api = user();
		asaas.loseAnswerOnCreate = true;

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(PaymentBodies.CARD_NUMBER)).andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("ACTIVE")).andExpect(jsonPath("$.card.last4").value("4444"));

		// The one that Asaas made is the one we hold, and nothing was created a second time.
		assertThat(asaas.subscriptionsAsked).hasSize(1);
		assertThat(asaas.alive()).containsExactly(subscriptionOf(api).asaasSubscriptionId());
	}

	@Test
	void aLostAnswerThatCannotBeConfirmedAsksToWaitAndTheNextTryTakesTheOrphanBack() throws Exception {
		ApiTestSupport api = user();
		asaas.loseAnswerOnCreate = true;
		asaas.listingFailure = new AsaasException(AsaasException.Kind.TIMEOUT, "slow");

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isServiceUnavailable());
		assertThat(subscriptionOf(api).asaasSubscriptionId()).isNull();
		assertThat(asaas.alive()).hasSize(1);

		asaas.loseAnswerOnCreate = false;
		asaas.listingFailure = null;
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());

		assertThat(asaas.subscriptionsAsked).hasSize(1);
		assertThat(asaas.alive()).containsExactly(subscriptionOf(api).asaasSubscriptionId());
	}

	@Test
	void anOrphanThatIsNotWhatWasAskedForIsRemoved() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.GET, "/billing").andExpect(status().isOk());
		String orphan = asaas.createBehindOurBack(api.userId(), PaymentMethod.BOLETO, 19900, "YEARLY");

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());

		assertThat(asaas.alive()).hasSize(1).doesNotContain(orphan);
	}

	@Test
	void aWebhookOfAnUnknownSubscriptionWithOurReferenceIsAttached() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.GET, "/billing").andExpect(status().isOk());
		change(api, s -> s.withCustomer("cus_known").withPlan(com.yelvo.plannu.billing.Plan.MONTHLY).withChargeCents(1990L));
		String body = "{\"id\":\"" + uid() + "\",\"event\":\"PAYMENT_CONFIRMED\",\"payment\":{\"id\":\"pay_x\",\"subscription\":\"sub_lost\","
			+ "\"customer\":\"cus_known\",\"value\":19.9,\"dueDate\":\"" + java.time.LocalDate.now() + "\",\"externalReference\":\"" + api.userId() + "\"}}";

		webhook(TOKEN, body).andExpect(status().isOk()).andExpect(jsonPath("$.outcome").value("APPLIED"));

		assertThat(subscriptionOf(api).asaasSubscriptionId()).isEqualTo("sub_lost");
		assertThat(subscriptionOf(api).status()).isEqualTo(SubscriptionStatus.ACTIVE);
		// A reference that is not ours, or an account that has a subscription, changes nothing.
		String other = body.replace("sub_lost", "sub_other").replace("\"id\":\"" + "", "\"id\":\"");
		webhook(TOKEN, other.replaceFirst("\"id\":\"[^\"]+\"", "\"id\":\"" + uid() + "\"")).andExpect(jsonPath("$.outcome").value("IGNORED"));
		webhook(TOKEN, body.replaceFirst("\"id\":\"[^\"]+\"", "\"id\":\"" + uid() + "\"").replace("sub_lost", "sub_x").replace(api.userId(), "not-a-uuid"))
			.andExpect(jsonPath("$.outcome").value("IGNORED"));
		assertThat(subscriptionOf(api).asaasSubscriptionId()).isEqualTo("sub_lost");
	}

}
