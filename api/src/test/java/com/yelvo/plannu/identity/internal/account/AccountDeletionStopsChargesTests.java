package com.yelvo.plannu.identity.internal.account;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.internal.PaymentBodies;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Asking to delete the account stops every charge: whatever Asaas has under the account, by the stored id and by the reference,
 * whatever the status says.
 */
class AccountDeletionStopsChargesTests extends AccountTestBase {

	@Test
	void aCanceledAccountThatSubscribedAgainAndAnOrphanAreAllRemoved() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk());
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.boleto()).andExpect(status().isOk());
		String orphan = asaas.createBehindOurBack(api.userId(), PaymentMethod.PIX, 1990, "MONTHLY");
		assertThat(asaas.alive()).hasSize(2).contains(orphan);

		requestDeletion(api);

		assertThat(asaas.alive()).isEmpty();
	}

	@Test
	void anActiveSubscriberIsStoppedToo() throws Exception {
		ApiTestSupport api = subscriber();
		assertThat(asaas.alive()).hasSize(1);

		requestDeletion(api);

		assertThat(asaas.alive()).isEmpty();
	}

}
