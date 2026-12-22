package com.yelvo.plannu.billing.internal.services;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.billing.internal.BillingTestBase;
import com.yelvo.plannu.billing.internal.PaymentBodies;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.TestPropertySource;

/**
 * The server as a whole has a ceiling on card attempts, whatever the accounts and addresses.
 */
@TestPropertySource(properties = { "plannu.billing.limits.card-in-total=2" })
class CardBrakesTotalTests extends BillingTestBase {

	@Test
	void theTotalCeilingStopsEveryone() throws Exception {
		asaas.cardResult = "REFUSED";
		for (int i = 0; i < 2; i++) {
			user().call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(PaymentBodies.CARD_NUMBER)).andExpect(status().isUnprocessableContent());
		}

		user().call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(PaymentBodies.CARD_NUMBER)).andExpect(status().isTooManyRequests())
			.andExpect(jsonPath("$.code").value("too_many_attempts"));
	}

}
