package com.yelvo.plannu.identity.internal.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.identity.internal.account.AccountTestBase;
import java.util.ArrayList;
import java.util.List;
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
import tools.jackson.databind.JsonNode;

/**
 * The gate that closes an account waiting to be deleted. The walker visits every mapped endpoint, whatever its method: each one
 * is refused with account_deletion_scheduled or is on the short list of what a scheduled account may still do. A new endpoint is
 * closed by default, and this test is what makes that a fact.
 */
class AccountGateTests extends AccountTestBase {

	private static final String UUID_1 = "00000000-0000-0000-0000-000000000001";

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping handlers;

	@Test
	void everyMappedEndpointIsClosedExceptTheThreeThingsAScheduledAccountMayDo() throws Exception {
		ApiTestSupport api = person();
		requestDeletion(api);
		Set<String> seen = new TreeSet<>();
		List<String> notClosed = new ArrayList<>();
		for (RequestMappingInfo info : handlers.getHandlerMethods().keySet()) {
			Set<org.springframework.web.bind.annotation.RequestMethod> methods = info.getMethodsCondition().getMethods();
			List<String> verbs = methods.isEmpty() ? List.of("POST") : methods.stream().map(Enum::name).toList();
			for (String verb : verbs) {
				for (String pattern : info.getPathPatternsCondition().getPatternValues()) {
					String key = verb + " " + pattern;
					seen.add(key);
					// The Asaas webhook is public (its own shared token, no person): there is no account for the gate to look at.
					if (AccountGateInterceptor.ALLOWED.contains(key) || key.equals("POST /billing/webhook")) {
						continue;
					}
					var response = api.perform(call(info, verb, pattern)).andReturn().getResponse();
					JsonNode body = response.getContentAsString().isEmpty() ? null : json.readTree(response.getContentAsString());
					// /admin is closed to anyone without the realm role before the account is even looked at: also a 403.
					boolean closed = response.getStatus() == 403 && (pattern.startsWith("/admin/")
						|| body != null && "account_deletion_scheduled".equals(body.path("code").asText()));
					if (!closed) {
						notClosed.add(key + " answered " + response.getStatus());
					}
				}
			}
		}

		assertThat(notClosed).isEmpty();
		assertThat(seen).hasSizeGreaterThan(60);
		// Nothing stale on the list: every entry is a real mapping.
		assertThat(seen).containsAll(AccountGateInterceptor.ALLOWED);
	}

	@Test
	void theAllowedEndpointsWorkWhileScheduled() throws Exception {
		ApiTestSupport api = person();
		requestDeletion(api);

		for (String allowed : AccountGateInterceptor.ALLOWED) {
			String[] parts = allowed.split(" ");
			if (parts[1].equals("/me/restore")) {
				continue;
			}
			assertThat(api.call(HttpMethod.valueOf(parts[0]), parts[1]).andReturn().getResponse().getStatus()).as(allowed).isEqualTo(200);
		}
	}

	private static MockHttpServletRequestBuilder call(RequestMappingInfo info, String verb, String pattern) {
		String path = pattern.replaceAll("\\{month}", "2026-01").replaceAll("\\{date}", "2026-01-01").replaceAll("\\{[^}]+}", UUID_1);
		MockHttpServletRequestBuilder builder = request(HttpMethod.valueOf(verb), path);
		MediaType type = info.getConsumesCondition().getConsumableMediaTypes().stream().findFirst().orElse(MediaType.APPLICATION_JSON);
		builder.contentType(type);
		builder.content(type.equals(MediaType.APPLICATION_JSON) ? "{}" : "x");
		return builder;
	}

}
