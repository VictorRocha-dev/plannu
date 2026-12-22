package com.yelvo.plannu.billing.internal.services;

import com.yelvo.plannu.billing.internal.PaymentBodies;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.TestPropertySource;

/**
 * The payment must not depend only on the webhook: while a subscription waits for its payment, GET /billing asks Asaas
 * (here with no pause between two questions; the pause itself is proved in BillingEndpointTests).
 */
@TestPropertySource(properties = "plannu.billing.status-check-interval=0s")
class PaymentPollingTests extends BillingTestBase {

	private ApiTestSupport subscribed() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
		return api;
	}

	@Test
	void aPaidChargeActivatesTheAccountWithoutTheWebhook() throws Exception {
		ApiTestSupport api = subscribed();
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("NONE")).andExpect(jsonPath("$.awaitingPayment").value(true));

		asaas.paymentStatus = "CONFIRMED";

		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("ACTIVE")).andExpect(jsonPath("$.access").value("FULL"))
			.andExpect(jsonPath("$.awaitingPayment").value(false)).andExpect(jsonPath("$.periodEndsOn").exists())
			.andExpect(jsonPath("$.nextCharge.cents").value(1990));
		// The write guard sees it at once, and the late webhook of the same payment changes nothing worse.
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Paid")).andExpect(status().isCreated());
		event(uid(), "PAYMENT_CONFIRMED", subscriptionOf(api).asaasSubscriptionId(), 1990L, "2026-12-22").andExpect(status().isOk());
		assertThat(subscriptionOf(api).status()).isEqualTo(SubscriptionStatus.ACTIVE);
	}

	@Test
	void aPixPaymentThatIsReceivedCountsToo() throws Exception {
		ApiTestSupport api = subscribed();
		asaas.paymentStatus = "RECEIVED";

		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("ACTIVE"));
	}

	@Test
	void anUnpaidChargeChangesNothing() throws Exception {
		ApiTestSupport api = subscribed();

		for (String status : new String[] { "PENDING", "OVERDUE", "REFUNDED" }) {
			asaas.paymentStatus = status;
			api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("NONE")).andExpect(jsonPath("$.awaitingPayment").value(true));
		}
	}

	@Test
	void whenAsaasDoesNotAnswerTheStoredStateIsShown() throws Exception {
		ApiTestSupport api = subscribed();
		asaas.paymentStatus = "CONFIRMED";
		asaas.failure = new AsaasException(AsaasException.Kind.TIMEOUT, "slow");

		api.call(HttpMethod.GET, "/billing").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("NONE"));

		asaas.failure = null;
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("ACTIVE"));
	}

	@Test
	void aLatePaymentOfAnOverdueAccountIsFoundToo() throws Exception {
		ApiTestSupport api = subscribed();
		event(uid(), "PAYMENT_OVERDUE", subscriptionOf(api).asaasSubscriptionId(), 1990L, "2026-12-01").andExpect(status().isOk());
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("PAST_DUE"));

		asaas.paymentStatus = "RECEIVED";

		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("ACTIVE"));
	}

	@Test
	void anActiveOrCanceledAccountIsNotPolled() throws Exception {
		ApiTestSupport api = subscribed();
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk());
		asaas.calls.clear();

		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("CANCELED"));

		assertThat(asaas.calls).isEmpty();
	}

}
