package com.yelvo.plannu.billing.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import com.yelvo.plannu.billing.internal.PaymentBodies;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * The address Asaas gets with a card is the person's: forwarded by the web app's server, and believed only when the token
 * was issued to plannu-web AND the caller proves to be that server with the shared secret.
 */
class ClientAddressTests extends BillingTestBase {

	private static final String SECRET = "bff-secret-for-tests-0123456789";

	private MockHttpServletRequestBuilder subscribe(String address, String proof) throws Exception {
		MockHttpServletRequestBuilder request = post("/billing/subscribe").contentType(MediaType.APPLICATION_JSON)
			.content(json.writeValueAsString(PaymentBodies.card(PaymentBodies.CARD_NUMBER)));
		if (address != null) {
			request.header("X-Plannu-Client-IP", address);
		}
		if (proof != null) {
			request.header("X-Plannu-Bff-Proof", proof);
		}
		return request;
	}

	private String sentToAsaas() {
		return asaas.subscriptionsAsked.getLast().remoteIp();
	}

	@Test
	void theWebServerForwardsThePersonsAddressWithItsProof() throws Exception {
		ApiTestSupport api = ApiTestSupport.ofClient(mvc, json, "plannu-web");

		api.perform(subscribe("203.0.113.9", SECRET)).andExpect(status().isOk());

		assertThat(sentToAsaas()).isEqualTo("203.0.113.9");
	}

	@Test
	void anIpv6AddressIsForwardedToo() throws Exception {
		ApiTestSupport api = ApiTestSupport.ofClient(mvc, json, "plannu-web");

		api.perform(subscribe("2001:db8::1", SECRET)).andExpect(status().isOk());

		assertThat(sentToAsaas()).isEqualTo("2001:db8::1");
	}

	@Test
	void aBrowserWithItsOwnWebTokenCannotForgeTheAddress() throws Exception {
		ApiTestSupport api = ApiTestSupport.ofClient(mvc, json, "plannu-web");

		api.perform(subscribe("203.0.113.9", null)).andExpect(status().isOk());
		assertThat(sentToAsaas()).isEqualTo("127.0.0.1");
		ApiTestSupport guesser = ApiTestSupport.ofClient(mvc, json, "plannu-web");
		guesser.perform(subscribe("203.0.113.9", "a-wrong-guess")).andExpect(status().isOk());
		assertThat(sentToAsaas()).isEqualTo("127.0.0.1");
	}

	@Test
	void theProofIsNotEnoughWithATokenOfAnotherClient() throws Exception {
		ApiTestSupport mobile = ApiTestSupport.ofClient(mvc, json, "plannu-mobile");
		mobile.perform(subscribe("203.0.113.9", SECRET)).andExpect(status().isOk());
		assertThat(sentToAsaas()).isEqualTo("127.0.0.1");

		user().perform(subscribe("203.0.113.9", SECRET)).andExpect(status().isOk());
		assertThat(sentToAsaas()).isEqualTo("127.0.0.1");
	}

	@Test
	void anAddressThatIsNotAnAddressIsIgnored() throws Exception {
		ApiTestSupport api = ApiTestSupport.ofClient(mvc, json, "plannu-web");

		api.perform(subscribe("1.2.3.4, 5.6.7.8", SECRET)).andExpect(status().isOk());

		assertThat(sentToAsaas()).isEqualTo("127.0.0.1");
	}

}
