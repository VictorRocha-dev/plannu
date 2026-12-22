package com.yelvo.plannu.billing.internal.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.TestcontainersConfiguration;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

/**
 * The server as someone who only configured courtesy accounts would run it: no Asaas key and no webhook token (the real
 * client, which has nothing to call). The app starts, subscribing says payments are unavailable, every webhook is refused,
 * and the listed e-mails are courtesy accounts.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@TestPropertySource(properties = { "plannu.billing.asaas.webhook-token=", "plannu.billing.asaas.api-key=",
	"plannu.billing.comp-emails=Friend@Example.com, other@example.com" })
class NoAsaasKeyTests {

	@Autowired
	private MockMvc mvc;
	@Autowired
	private ObjectMapper json;

	@Test
	void subscribingSaysPaymentsAreUnavailable() throws Exception {
		new ApiTestSupport(mvc, json).call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY", "cpf", "529.982.247-25"))
			.andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.detail").value("Pagamentos indisponíveis no momento."));
		new ApiTestSupport(mvc, json).call(HttpMethod.GET, "/billing/payments").andExpect(status().isOk()).andExpect(jsonPath("$.payments.length()").value(0));
	}

	@Test
	void withoutAConfiguredTokenEveryWebhookIs401() throws Exception {
		String body = "{\"id\":\"" + UUID.randomUUID() + "\",\"event\":\"PAYMENT_CONFIRMED\"}";

		mvc.perform(post("/billing/webhook").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isUnauthorized());
		mvc.perform(post("/billing/webhook").contentType(MediaType.APPLICATION_JSON).content(body).header("asaas-access-token", ""))
			.andExpect(status().isUnauthorized());
		mvc.perform(post("/billing/webhook").contentType(MediaType.APPLICATION_JSON).content(body).header("asaas-access-token", "anything"))
			.andExpect(status().isUnauthorized());
	}

	@Test
	void theListedEmailsAreCourtesyAccountsAndOthersAreNot() throws Exception {
		ApiTestSupport friend = new ApiTestSupport(mvc, json, "friend@example.com");
		ApiTestSupport stranger = new ApiTestSupport(mvc, json);

		friend.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("COMP")).andExpect(jsonPath("$.access").value("FULL"))
			.andExpect(jsonPath("$.trialDaysLeft").doesNotExist());
		friend.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY", "cpf", "529.982.247-25")).andExpect(status().isConflict());
		stranger.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("TRIALING"));
	}

}
