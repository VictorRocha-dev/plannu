package com.yelvo.plannu.billing.internal.providers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.yelvo.plannu.billing.internal.providers.AsaasException.Kind;
import java.io.IOException;
import java.net.SocketTimeoutException;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

/**
 * The Asaas adapter, answered by {@link MockRestServiceServer}: nothing here reaches the network.
 */
class HttpAsaasGatewayTests {

	private static final String BASE = HttpAsaasGateway.SANDBOX;

	private MockRestServiceServer server;
	private HttpAsaasGateway gateway;

	@BeforeEach
	void arrange() {
		RestClient.Builder builder = HttpAsaasGateway.builder(BASE);
		server = MockRestServiceServer.bindTo(builder).build();
		gateway = new HttpAsaasGateway(JsonMapper.builder().build(), builder.build(), "key-123", Duration.ofSeconds(1));
	}

	@Test
	void picksTheHostByEnvironment() {
		assertThat(HttpAsaasGateway.hostOf("production")).isEqualTo(HttpAsaasGateway.PRODUCTION);
		assertThat(HttpAsaasGateway.hostOf(" Production ")).isEqualTo(HttpAsaasGateway.PRODUCTION);
		assertThat(HttpAsaasGateway.hostOf("sandbox")).isEqualTo(HttpAsaasGateway.SANDBOX);
		assertThat(HttpAsaasGateway.hostOf(null)).isEqualTo(HttpAsaasGateway.SANDBOX);
	}

	@Test
	void withoutAKeyNothingIsCalled() {
		HttpAsaasGateway none = new HttpAsaasGateway(JsonMapper.builder().build(), "https://example.invalid/v3", "  ", Duration.ofSeconds(1));
		assertThat(none.configured()).isFalse();
		assertThatThrownBy(() -> none.getSubscription("sub_1")).isInstanceOfSatisfying(AsaasException.class, e -> assertThat(e.kind()).isEqualTo(Kind.CONFIG));
		assertThat(new HttpAsaasGateway(JsonMapper.builder().build(), "https://example.invalid/v3", null, Duration.ofSeconds(1)).configured()).isFalse();
	}

	@Test
	void reusesAnExistingCustomerFoundByTheExternalReference() {
		server.expect(requestTo(BASE + "/customers?externalReference=user-1&limit=10")).andExpect(method(HttpMethod.GET))
			.andExpect(header("access_token", "key-123")).andExpect(header("User-Agent", "Plannu/1.0"))
			.andRespond(withSuccess("{\"data\":[{\"id\":\"cus_gone\",\"deleted\":true},{\"id\":\"cus_1\",\"deleted\":false}]}", MediaType.APPLICATION_JSON));

		PaymentGateway.Customer customer = gateway.findOrCreateCustomer(new PaymentGateway.CustomerInput("Ana", "ana@example.com", "52998224725", "user-1"));

		assertThat(customer).isEqualTo(new PaymentGateway.Customer("cus_1", false));
		server.verify();
	}

	@Test
	void createsTheCustomerWhenThereIsNone() {
		server.expect(requestTo(BASE + "/customers?externalReference=user-2&limit=10"))
			.andRespond(withSuccess("{\"data\":[]}", MediaType.APPLICATION_JSON));
		server.expect(requestTo(BASE + "/customers")).andExpect(method(HttpMethod.POST))
			.andExpect(jsonPath("$.cpfCnpj").value("52998224725")).andExpect(jsonPath("$.externalReference").value("user-2"))
			.andRespond(withSuccess("{\"id\":\"cus_2\"}", MediaType.APPLICATION_JSON));

		assertThat(gateway.findOrCreateCustomer(new PaymentGateway.CustomerInput("Ana", "ana@example.com", "52998224725", "user-2")).id())
			.isEqualTo("cus_2");
		server.verify();
	}

	@Test
	void createsASubscriptionInReaisWithTheCustomerPickingTheMethod() {
		server.expect(requestTo(BASE + "/subscriptions")).andExpect(method(HttpMethod.POST))
			.andExpect(jsonPath("$.value").value(19.9)).andExpect(jsonPath("$.billingType").value("UNDEFINED"))
			.andExpect(jsonPath("$.cycle").value("MONTHLY")).andExpect(jsonPath("$.nextDueDate").value("2026-12-22"))
			.andExpect(jsonPath("$.callback.successUrl").value("https://plannu.test/assinatura/sucesso"))
			.andExpect(jsonPath("$.callback.autoRedirect").value(true))
			.andRespond(withSuccess("{\"id\":\"sub_1\",\"cycle\":\"MONTHLY\",\"status\":\"ACTIVE\"}", MediaType.APPLICATION_JSON));

		PaymentGateway.GatewaySubscription created = gateway.createSubscription(new PaymentGateway.SubscriptionInput("cus_1", 1990, "MONTHLY",
			LocalDate.parse("2026-12-22"), "Plannu mensal", "user-1", "https://plannu.test/assinatura/sucesso"));

		assertThat(created).isEqualTo(new PaymentGateway.GatewaySubscription("sub_1", "MONTHLY", "ACTIVE", false));
	}

	@Test
	void readsAndCancelsASubscriptionWithTheIdEncoded() {
		server.expect(requestTo(BASE + "/subscriptions/sub%2F1")).andExpect(method(HttpMethod.GET))
			.andRespond(withSuccess("{\"id\":\"sub/1\",\"deleted\":true}", MediaType.APPLICATION_JSON));
		server.expect(requestTo(BASE + "/subscriptions/sub_2")).andExpect(method(HttpMethod.DELETE))
			.andRespond(withSuccess("{\"deleted\":true,\"id\":\"sub_2\"}", MediaType.APPLICATION_JSON));

		assertThat(gateway.getSubscription("sub/1").deleted()).isTrue();
		gateway.cancelSubscription("sub_2");
		server.verify();
	}

	@Test
	void listsPaymentsInCents() {
		String page = "{\"data\":[{\"id\":\"pay_1\",\"value\":19.9,\"status\":\"PENDING\",\"billingType\":\"UNDEFINED\",\"dueDate\":\"2026-12-22\","
			+ "\"paymentDate\":\"2026-12-20\",\"clientPaymentDate\":null,\"description\":\"Plannu mensal\",\"invoiceUrl\":\"https://sandbox.asaas.com/i/1\","
			+ "\"transactionReceiptUrl\":null,\"deleted\":false},{\"id\":\"pay_2\",\"value\":0.1,\"dueDate\":\"nope\",\"deleted\":true}]}";
		server.expect(requestTo(BASE + "/subscriptions/sub_1/payments")).andRespond(withSuccess(page, MediaType.APPLICATION_JSON));
		server.expect(requestTo(BASE + "/payments?customer=cus_1&limit=24")).andRespond(withSuccess(page, MediaType.APPLICATION_JSON));

		List<PaymentGateway.Payment> payments = gateway.listSubscriptionPayments("sub_1");

		assertThat(payments).hasSize(2);
		assertThat(payments.get(0)).isEqualTo(new PaymentGateway.Payment("pay_1", LocalDate.parse("2026-12-22"), LocalDate.parse("2026-12-20"), 1990,
			"PENDING", "UNDEFINED", "Plannu mensal", "https://sandbox.asaas.com/i/1", null, false));
		assertThat(payments.get(1).dueDate()).isNull();
		assertThat(payments.get(1).deleted()).isTrue();
		assertThat(gateway.listCustomerPayments("cus_1", 24)).hasSize(2);
	}

	@Test
	void anErrorStatusBecomesATypedErrorWithTheCodesAndNoDocument() {
		server.expect(requestTo(BASE + "/customers?externalReference=u&limit=10")).andRespond(withSuccess("{\"data\":[]}", MediaType.APPLICATION_JSON));
		server.expect(requestTo(BASE + "/customers"))
			.andRespond(withStatus(HttpStatus.BAD_REQUEST).contentType(MediaType.APPLICATION_JSON)
				.body("{\"errors\":[{\"code\":\"invalid_cpfCnpj\",\"description\":\"O CPF 529.982.247-25 e invalido.\"},{\"description\":\"Outro.\"}]}"));

		assertThatThrownBy(() -> gateway.findOrCreateCustomer(new PaymentGateway.CustomerInput("A", "a@example.com", "52998224725", "u")))
			.isInstanceOfSatisfying(AsaasException.class, e -> {
				assertThat(e.kind()).isEqualTo(Kind.HTTP);
				assertThat(e.status()).isEqualTo(400);
				assertThat(e.codes()).containsExactly("invalid_cpfCnpj");
				assertThat(e.getMessage()).doesNotContain("529.982.247-25", "52998224725").contains("***", "Outro.");
			});
	}

	@Test
	void anErrorWithoutABodyHasNoDetail() {
		server.expect(requestTo(BASE + "/subscriptions/sub_9")).andRespond(withStatus(HttpStatus.NOT_FOUND));

		assertThatThrownBy(() -> gateway.getSubscription("sub_9")).isInstanceOfSatisfying(AsaasException.class, e -> {
			assertThat(e.status()).isEqualTo(404);
			assertThat(e.getMessage()).contains("no detail");
		});
	}

	@Test
	void aTimeoutAndANetworkFailureAreTold() {
		server.expect(requestTo(BASE + "/subscriptions/a")).andRespond(withException(new SocketTimeoutException("read timed out")));
		server.expect(requestTo(BASE + "/subscriptions/b")).andRespond(withException(new IOException("connection reset")));

		assertThatThrownBy(() -> gateway.getSubscription("a")).isInstanceOfSatisfying(AsaasException.class, e -> assertThat(e.kind()).isEqualTo(Kind.TIMEOUT));
		assertThatThrownBy(() -> gateway.getSubscription("b")).isInstanceOfSatisfying(AsaasException.class, e -> assertThat(e.kind()).isEqualTo(Kind.NETWORK));
	}

	@Test
	void anAnswerThatIsNotWhatAsaasPromisesIsRefused() {
		server.expect(requestTo(BASE + "/subscriptions/a")).andRespond(withSuccess("not json", MediaType.APPLICATION_JSON));
		server.expect(requestTo(BASE + "/subscriptions/b")).andRespond(withSuccess("{\"cycle\":\"MONTHLY\"}", MediaType.APPLICATION_JSON));
		server.expect(requestTo(BASE + "/subscriptions/c")).andRespond(withSuccess("", MediaType.APPLICATION_JSON));

		for (String id : List.of("a", "b", "c")) {
			assertThatThrownBy(() -> gateway.getSubscription(id)).isInstanceOfSatisfying(AsaasException.class, e -> assertThat(e.kind()).isEqualTo(Kind.RESPONSE));
		}
	}

}
