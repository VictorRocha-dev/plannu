package com.yelvo.plannu.billing.internal.services;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import com.yelvo.plannu.billing.internal.PaymentBodies;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.TestPropertySource;

/**
 * Trying cards is limited per account, per address and in total: new accounts do not reset the brake on one address.
 */
@TestPropertySource(properties = { "plannu.billing.limits.card-per-address=3", "plannu.billing.limits.card-in-total=1000000" })
class CardBrakesTests extends BillingTestBase {

	@Test
	void manyAccountsFromOneAddressAreStopped() throws Exception {
		asaas.cardResult = "REFUSED";
		for (int i = 0; i < 3; i++) {
			user().call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(PaymentBodies.CARD_NUMBER)).andExpect(status().isUnprocessableContent());
		}

		user().call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(PaymentBodies.CARD_NUMBER)).andExpect(status().isTooManyRequests())
			.andExpect(jsonPath("$.code").value("too_many_attempts"));
		// A Pix is not a card test.
		ApiTestSupport pix = user();
		pix.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
	}

}
