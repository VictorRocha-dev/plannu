package com.yelvo.plannu.billing.internal.services;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import com.yelvo.plannu.billing.internal.PaymentBodies;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.TestPropertySource;

/**
 * A server can offer the monthly plan only: with the yearly price at 0 the plan is not listed and cannot be asked for.
 */
@TestPropertySource(properties = "plannu.billing.yearly-price-cents=0")
class YearlyPlanOffTests extends BillingTestBase {

	@Test
	void theYearlyPlanIsNeitherListedNorAccepted() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.plans.length()").value(1));
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.body("YEARLY", "PIX", null)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("plan"));
		api.call(HttpMethod.POST, "/billing/plan", Map.of("plan", "YEARLY")).andExpect(status().isBadRequest());
	}

}
