package com.yelvo.plannu.demo.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.billing.internal.rules.WritePolicy;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/**
 * The demo reads and nothing else, decided by the same guard as the subscription (WriteGuardTests), with no allow list: the
 * walker visits every mapped endpoint that is not a read and every one must answer 402 with the code demo_read_only (or 403
 * from security, for the admin panel).
 */
class DemoReadOnlyTests extends DemoTestBase {

	private static final String UUID_1 = "00000000-0000-0000-0000-000000000001";

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping handlers;

	@Test
	void theRefusalIsAFriendlyProblemWithItsOwnCode() throws Exception {
		mvc.perform(request(HttpMethod.POST, "/accounts").with(demo()).contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Nova\"}"))
			.andExpect(status().isPaymentRequired())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.code").value("demo_read_only"))
			.andExpect(jsonPath("$.detail").value("Esta é uma demonstração. Nada é salvo."))
			.andExpect(jsonPath("$.status").value(402));
	}

	@Test
	void everyMappedEndpointThatIsNotAReadIsRefusedWithNoAllowList() throws Exception {
		Set<String> seen = new TreeSet<>();
		List<String> notRefused = new ArrayList<>();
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
					var response = mvc.perform(call(info, verb, pattern).with(demo())).andReturn().getResponse();
					// The panel is closed one layer earlier: security wants the admin role in a token of the web client.
					boolean refused = pattern.startsWith("/admin/") ? response.getStatus() == 403
						: response.getStatus() == 402 && response.getContentAsString().contains("demo_read_only");
					if (!refused) {
						notRefused.add(key + " answered " + response.getStatus());
					}
				}
			}
		}

		assertThat(notRefused).isEmpty();
		assertThat(seen).hasSizeGreaterThan(40);
		// What a read only subscription keeps open is closed to the demo: nothing is on any list.
		assertThat(seen).containsAll(WritePolicy.ALLOWED);
	}

	@Test
	void notEvenTheWayToPayOrThePreferencesAreOpen() throws Exception {
		for (String path : List.of("/billing/subscribe", "/billing/cancel", "/billing/webhook")) {
			mvc.perform(request(HttpMethod.POST, path).with(demo()).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isPaymentRequired());
		}
		mvc.perform(request(HttpMethod.PUT, "/preferences").with(demo()).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isPaymentRequired());
		mvc.perform(request(HttpMethod.PUT, "/preferences/onboarding").with(demo()).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isPaymentRequired());
	}

	@Test
	void theDataDoesNotLeaveEitherAndTheAdminPanelIsNeverTheirs() throws Exception {
		asDemo(HttpMethod.GET, "/export/data").andExpect(status().isPaymentRequired()).andExpect(jsonPath("$.code").value("demo_read_only"));
		asDemo(HttpMethod.GET, "/export/transactions").andExpect(status().isPaymentRequired());
		// The panel is closed to the demo client twice: security wants the admin role in a token of the web client, and the write
		// guard refuses the demo anyway. Even a demo token that somehow carried the admin role does not open it.
		for (String path : List.of("/admin/users", "/admin/server", "/admin/subscriptions/summary")) {
			mvc.perform(request(HttpMethod.GET, path).with(jwt().jwt(j -> j.subject("x").claim("azp", "plannu-demo")).authorities(new SimpleGrantedAuthority("ROLE_plannu-admin"))))
				.andExpect(status().isForbidden());
			asDemo(HttpMethod.GET, path).andExpect(status().isForbidden());
		}
	}

	@Test
	void readsStillWorkAndAnUnknownAddressIsStillNotFound() throws Exception {
		asDemo(HttpMethod.GET, "/accounts").andExpect(status().isOk());
		asDemo(HttpMethod.GET, "/me").andExpect(status().isOk());
		asDemo(HttpMethod.GET, "/billing").andExpect(status().isOk());
		asDemo(HttpMethod.GET, "/nothing-here").andExpect(status().isNotFound());
	}

	@Test
	void theDemoIsReadOnlyEvenWhereTheServerDoesNotChargeAndNeverHasAPlan() throws Exception {
		// The tests run with billing off (a server you host): nobody is blocked by a subscription, and the demo still is.
		asDemo(HttpMethod.GET, "/billing").andExpect(jsonPath("$.enabled").value(false)).andExpect(jsonPath("$.plan").doesNotExist()).andExpect(jsonPath("$.canCancel").value(false));
		asDemo(HttpMethod.POST, "/billing/subscribe").andExpect(status().isPaymentRequired()).andExpect(jsonPath("$.code").value("demo_read_only"));
		asDemo(HttpMethod.POST, "/accounts").andExpect(status().isPaymentRequired()).andExpect(jsonPath("$.code").value("demo_read_only"));
		asDemo(HttpMethod.GET, "/billing").andExpect(jsonPath("$.plan").doesNotExist());
	}

	private static MockHttpServletRequestBuilder call(RequestMappingInfo info, String verb, String pattern) {
		String path = pattern.replaceAll("\\{month}", "2026-01").replaceAll("\\{date}", "2026-01-01").replaceAll("\\{[^}]+}", UUID_1);
		MockHttpServletRequestBuilder builder = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request(HttpMethod.valueOf(verb), path);
		MediaType type = info.getConsumesCondition().getConsumableMediaTypes().stream().findFirst().orElse(MediaType.APPLICATION_JSON);
		builder.contentType(type);
		builder.content(type.equals(MediaType.APPLICATION_JSON) ? "{}" : "x");
		return builder;
	}

	@SuppressWarnings("unused")
	private static String unused() {
		return UUID.randomUUID().toString();
	}

}
