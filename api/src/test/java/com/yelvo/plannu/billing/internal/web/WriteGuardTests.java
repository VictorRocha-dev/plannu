package com.yelvo.plannu.billing.internal.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import com.yelvo.plannu.billing.internal.rules.WritePolicy;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/**
 * The one place that blocks writes: every request that changes data answers 402 problem+json when the subscription only allows
 * reading, decided by HTTP method with an explicit allow list. The walker below is what makes "a new endpoint is protected by
 * default" a fact: it visits every mapped write endpoint.
 */
class WriteGuardTests extends BillingTestBase {

	private static final String UUID_1 = "00000000-0000-0000-0000-000000000001";

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping handlers;

	private ApiTestSupport readOnlyUser() throws Exception {
		ApiTestSupport api = user();
		change(api, s -> s.withStatus(SubscriptionStatus.EXPIRED));
		return api;
	}

	@Test
	void aReadOnlyAccountGets402WithTheCodeAndTheMessage() throws Exception {
		ApiTestSupport api = readOnlyUser();

		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Nova")).andExpect(status().isPaymentRequired())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.code").value("subscription_required"))
			.andExpect(jsonPath("$.detail").value("Sua assinatura venceu. Assine para continuar editando."))
			.andExpect(jsonPath("$.status").value(402));
	}

	@Test
	void readsAndExportsAlwaysWork() throws Exception {
		ApiTestSupport api = readOnlyUser();

		api.call(HttpMethod.GET, "/accounts").andExpect(status().isOk());
		api.call(HttpMethod.GET, "/me").andExpect(status().isOk());
		api.call(HttpMethod.GET, "/preferences").andExpect(status().isOk());
		api.call(HttpMethod.GET, "/billing").andExpect(status().isOk()).andExpect(jsonPath("$.access").value("READ_ONLY"));
		api.call(HttpMethod.GET, "/export/data").andExpect(status().isOk());
	}

	@Test
	void preferencesAreNotOnTheListBecauseTheWebDoesNotAllowThemEither() throws Exception {
		ApiTestSupport api = readOnlyUser();

		api.call(HttpMethod.PUT, "/preferences", Map.of("transactionsOrder", "ASC", "dailyBalance", true)).andExpect(status().isPaymentRequired());
	}

	@Test
	void theWayBackToFullAccessStaysOpen() throws Exception {
		ApiTestSupport api = readOnlyUser();

		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY", "cpf", CPF)).andExpect(status().isOk());
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk());
		api.call(HttpMethod.POST, "/imports/statements/preview").andExpect(status().is(org.hamcrest.Matchers.not(402)));
	}

	@Test
	void theAccessIsRightAfterAPaymentAndAfterATrialStillRunning() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "In trial")).andExpect(status().isCreated());
		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY", "cpf", CPF)).andExpect(status().isOk());
		String subscription = subscriptionOf(api).asaasSubscriptionId();
		change(api, s -> s.withStatus(SubscriptionStatus.EXPIRED));
		// The refusal is now cached for this account...
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Blocked")).andExpect(status().isPaymentRequired());

		// ...and the payment must lift it at once, not when the cache expires.
		event(uid(), "PAYMENT_CONFIRMED", subscription, 1990L, LocalDate.now(ZoneOffset.ofHours(-3)).toString()).andExpect(status().isOk());

		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Paid")).andExpect(status().isCreated());
	}

	@Test
	void everyMappedWriteEndpointIsEitherBlockedOrOnTheAllowList() throws Exception {
		ApiTestSupport api = readOnlyUser();
		Set<String> seen = new TreeSet<>();
		List<String> notBlocked = new ArrayList<>();
		for (RequestMappingInfo info : handlers.getHandlerMethods().keySet()) {
			Set<org.springframework.web.bind.annotation.RequestMethod> methods = info.getMethodsCondition().getMethods();
			List<String> verbs = methods.isEmpty() ? List.of("POST") : methods.stream().map(Enum::name).toList();
			for (String verb : verbs) {
				if (Set.of("GET", "HEAD", "OPTIONS").contains(verb)) {
					continue;
				}
				for (String pattern : info.getPathPatternsCondition().getPatternValues()) {
					String key = verb + " " + pattern;
					seen.add(key);
					int status = api.perform(call(info, verb, pattern)).andReturn().getResponse().getStatus();
					boolean allowed = WritePolicy.ALLOWED.contains(key);
					if (allowed == (status == 402)) {
						notBlocked.add(key + " answered " + status + (allowed ? " but is on the allow list" : " but is not on the allow list"));
					}
				}
			}
		}

		assertThat(notBlocked).isEmpty();
		assertThat(seen).hasSizeGreaterThan(40);
		// Nothing stale on the list: every entry is a real mapping.
		assertThat(seen).containsAll(WritePolicy.ALLOWED);
	}

	private static MockHttpServletRequestBuilder call(RequestMappingInfo info, String verb, String pattern) {
		String path = pattern.replaceAll("\\{month}", "2026-01").replaceAll("\\{date}", "2026-01-01").replaceAll("\\{[^}]+}", UUID_1);
		MockHttpServletRequestBuilder builder = request(HttpMethod.valueOf(verb), path);
		// A mapping that consumes only one type is not even found with another, and the guard would never be asked.
		MediaType type = info.getConsumesCondition().getConsumableMediaTypes().stream().findFirst().orElse(MediaType.APPLICATION_JSON);
		builder.contentType(type);
		builder.content(type.equals(MediaType.APPLICATION_JSON) ? "{}" : "x");
		return builder;
	}

}
