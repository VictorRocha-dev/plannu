package com.yelvo.plannu.billing.internal.web;

import com.yelvo.plannu.billing.internal.PaymentBodies;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.TestPropertySource;

/**
 * A server you host yourself ({@code plannu.billing.enabled=false}): no charge and no blocking.
 */
@TestPropertySource(properties = "plannu.billing.enabled=false")
class BillingDisabledTests extends BillingTestBase {

	@Test
	void billingSaysItIsOffAndNothingIsBlockedEvenWithAnExpiredRow() throws Exception {
		ApiTestSupport api = user();
		change(api, s -> s.withStatus(SubscriptionStatus.EXPIRED));

		api.call(HttpMethod.GET, "/billing").andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(false))
			.andExpect(jsonPath("$.access").value("FULL")).andExpect(jsonPath("$.status").doesNotExist())
			.andExpect(jsonPath("$.canCancel").value(false));
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Free")).andExpect(status().isCreated());
	}

	@Test
	void thereIsNothingToSubscribeToOrCancelAndNoWebhook() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("A cobrança está desativada neste servidor."));
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isConflict());
		api.call(HttpMethod.GET, "/billing/payments").andExpect(status().isConflict());
		event(uid(), "PAYMENT_CONFIRMED", "sub_x", 1990L, null).andExpect(status().isNotFound());
	}

}
