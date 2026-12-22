package com.yelvo.plannu.billing.internal.providers;

import com.yelvo.plannu.billing.internal.providers.AsaasException.Kind;
import java.math.BigDecimal;
import java.net.SocketTimeoutException;
import java.net.http.HttpClient;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Asaas REST v3 (https://docs.asaas.com, "Autenticação"): sandbox https://api-sandbox.asaas.com/v3, production
 * https://api.asaas.com/v3, the key in the {@code access_token} header and a User-Agent (required for accounts created
 * after 13/06/2024). Every call has a timeout and fails with a typed {@link AsaasException}. Nothing here logs, and no call
 * is retried: creating a customer or a subscription twice is worse than asking the person to try again.
 * Without an API key every call fails with {@link Kind#CONFIG}, so the app starts and says payments are unavailable.
 */
public class HttpAsaasGateway implements PaymentGateway {

	public static final String SANDBOX = "https://api-sandbox.asaas.com/v3";
	public static final String PRODUCTION = "https://api.asaas.com/v3";

	private static final String USER_AGENT = "Plannu/1.0";

	private final RestClient http;
	private final ObjectMapper json;
	private final String apiKey;
	private final Duration timeout;

	public HttpAsaasGateway(ObjectMapper json, String baseUrl, String apiKey, Duration timeout) {
		this(json, client(baseUrl, timeout), apiKey, timeout);
	}

	/** The client is given so a test can answer in place of Asaas. */
	HttpAsaasGateway(ObjectMapper json, RestClient http, String apiKey, Duration timeout) {
		this.json = json;
		this.http = http;
		this.apiKey = apiKey == null ? "" : apiKey.trim();
		this.timeout = timeout;
	}

	/** The host of an environment: production only for "production", the sandbox for anything else. */
	public static String hostOf(String env) {
		return "production".equalsIgnoreCase(env == null ? "" : env.trim()) ? PRODUCTION : SANDBOX;
	}

	/** The builder to hand to the test, with the host Asaas would be called on. */
	static RestClient.Builder builder(String baseUrl) {
		return RestClient.builder().baseUrl(baseUrl);
	}

	private static RestClient client(String baseUrl, Duration timeout) {
		HttpClient client = HttpClient.newBuilder().connectTimeout(timeout).build();
		JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(client);
		factory.setReadTimeout(timeout);
		return builder(baseUrl).requestFactory(factory).build();
	}

	public boolean configured() {
		return !apiKey.isEmpty();
	}

	@Override
	public Customer findOrCreateCustomer(CustomerInput input) {
		JsonNode found = call(HttpMethod.GET, "/customers?externalReference={ref}&limit=10", null, input.externalReference());
		for (JsonNode item : found.path("data")) {
			if (!item.path("deleted").asBoolean(false)) {
				return customer(item);
			}
		}
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("name", input.name());
		body.put("email", input.email());
		body.put("cpfCnpj", input.cpfCnpj());
		body.put("externalReference", input.externalReference());
		return customer(call(HttpMethod.POST, "/customers", body));
	}

	@Override
	public GatewaySubscription createSubscription(SubscriptionInput input) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("customer", input.customerId());
		body.put("value", BigDecimal.valueOf(input.valueCents(), 2));
		body.put("cycle", input.cycle());
		body.put("billingType", "UNDEFINED");
		body.put("nextDueDate", input.nextDueDate().toString());
		body.put("description", input.description());
		body.put("externalReference", input.externalReference());
		if (input.successUrl() != null) {
			body.put("callback", Map.of("successUrl", input.successUrl(), "autoRedirect", true));
		}
		return subscription(call(HttpMethod.POST, "/subscriptions", body));
	}

	@Override
	public GatewaySubscription getSubscription(String id) {
		return subscription(call(HttpMethod.GET, "/subscriptions/{id}", null, id));
	}

	@Override
	public void cancelSubscription(String id) {
		call(HttpMethod.DELETE, "/subscriptions/{id}", null, id);
	}

	@Override
	public List<Payment> listSubscriptionPayments(String subscriptionId) {
		return payments(call(HttpMethod.GET, "/subscriptions/{id}/payments", null, subscriptionId));
	}

	@Override
	public List<Payment> listCustomerPayments(String customerId, int limit) {
		return payments(call(HttpMethod.GET, "/payments?customer={customer}&limit={limit}", null, customerId, limit));
	}

	private JsonNode call(HttpMethod method, String uri, Object body, Object... variables) {
		if (!configured()) {
			throw new AsaasException(Kind.CONFIG, "ASAAS_API_KEY is not set.");
		}
		String where = method + " " + uri.split("\\?")[0];
		try {
			RestClient.RequestBodySpec request = http.method(method).uri(uri, variables)
				.header("access_token", apiKey).header("User-Agent", USER_AGENT).accept(MediaType.APPLICATION_JSON);
			if (body != null) {
				request.contentType(MediaType.APPLICATION_JSON).body(json.writeValueAsString(body));
			}
			return request.exchange((req, response) -> {
				byte[] bytes = response.getBody().readAllBytes();
				JsonNode parsed = parse(bytes);
				if (response.getStatusCode().isError()) {
					throw httpError(where, response.getStatusCode().value(), parsed);
				}
				if (parsed == null) {
					throw new AsaasException(Kind.RESPONSE, "Invalid answer from Asaas (" + where + ").");
				}
				return parsed;
			});
		}
		catch (ResourceAccessException e) {
			if (isTimeout(e)) {
				throw new AsaasException(Kind.TIMEOUT, "Asaas did not answer in " + timeout.toMillis() + " ms (" + where + ").", 0, List.of(), e);
			}
			throw new AsaasException(Kind.NETWORK, "Network failure calling Asaas (" + where + ").", 0, List.of(), e);
		}
	}

	private JsonNode parse(byte[] bytes) {
		if (bytes.length == 0) {
			return null;
		}
		try {
			return json.readTree(bytes);
		}
		catch (JacksonException e) {
			return null;
		}
	}

	private static AsaasException httpError(String where, int status, JsonNode body) {
		List<String> descriptions = new ArrayList<>();
		List<String> codes = new ArrayList<>();
		if (body != null) {
			for (JsonNode error : body.path("errors")) {
				if (error.hasNonNull("description")) {
					descriptions.add(error.get("description").asString());
				}
				if (error.hasNonNull("code")) {
					codes.add(error.get("code").asString());
				}
			}
		}
		String detail = descriptions.isEmpty() ? "no detail" : String.join(" ", descriptions);
		return new AsaasException(Kind.HTTP, "Asaas answered " + status + " (" + where + "): " + detail, status, codes, null);
	}

	private static boolean isTimeout(Throwable e) {
		for (Throwable cause = e; cause != null; cause = cause.getCause()) {
			if (cause instanceof HttpTimeoutException || cause instanceof SocketTimeoutException) {
				return true;
			}
			if (cause.getCause() == cause) {
				break;
			}
		}
		return false;
	}

	private static Customer customer(JsonNode node) {
		return new Customer(required(node, "id"), node.path("deleted").asBoolean(false));
	}

	private static GatewaySubscription subscription(JsonNode node) {
		return new GatewaySubscription(required(node, "id"), node.path("cycle").asString(""), node.path("status").asString(""),
			node.path("deleted").asBoolean(false));
	}

	private static List<Payment> payments(JsonNode page) {
		List<Payment> payments = new ArrayList<>();
		for (JsonNode p : page.path("data")) {
			payments.add(new Payment(required(p, "id"), day(p.path("dueDate")),
				day(p.hasNonNull("clientPaymentDate") ? p.get("clientPaymentDate") : p.path("paymentDate")),
				Math.round(p.path("value").asDouble(0) * 100), p.path("status").asString(""), p.path("billingType").asString(""),
				p.hasNonNull("description") ? p.get("description").asString() : null,
				p.hasNonNull("invoiceUrl") ? p.get("invoiceUrl").asString() : null,
				p.hasNonNull("transactionReceiptUrl") ? p.get("transactionReceiptUrl").asString() : null,
				p.path("deleted").asBoolean(false)));
		}
		return payments;
	}

	private static String required(JsonNode node, String field) {
		if (!node.hasNonNull(field)) {
			throw new AsaasException(Kind.RESPONSE, "Invalid answer from Asaas: no " + field + ".");
		}
		return node.get(field).asString();
	}

	private static LocalDate day(JsonNode node) {
		try {
			return node.isString() ? LocalDate.parse(node.asString()) : null;
		}
		catch (DateTimeParseException e) {
			return null;
		}
	}

}
