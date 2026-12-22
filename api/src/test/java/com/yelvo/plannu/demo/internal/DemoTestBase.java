package com.yelvo.plannu.demo.internal;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;

import com.yelvo.plannu.investments.internal.InvestmentsTestBase;
import java.util.UUID;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import tools.jackson.databind.JsonNode;

/**
 * Arrangement of the demo tests: the API with the demo switched on, a clock the test sets and the fake market, and a way to
 * call it as the demo (a token issued to the demo client, whose subject says nothing, as the one Keycloak gives the web server).
 */
@TestPropertySource(properties = "plannu.demo.enabled=true")
public abstract class DemoTestBase extends InvestmentsTestBase {

	/** The token of the demo client; every call gets a different subject, to show the subject is not what makes it the demo. */
	protected static RequestPostProcessor demo() {
		return jwt().jwt(j -> j.subject(UUID.randomUUID().toString()).claim("azp", "plannu-demo").claim("aud", java.util.List.of("plannu-api")));
	}

	protected ResultActions asDemo(HttpMethod method, String path) throws Exception {
		return mvc.perform(MockMvcRequestBuilders.request(method, path).with(demo()));
	}

	protected JsonNode demoJson(String path) throws Exception {
		return json.readTree(asDemo(HttpMethod.GET, path).andReturn().getResponse().getContentAsString());
	}

	protected MockMvc mockMvc() {
		return mvc;
	}

	protected MockHttpServletRequestBuilder request(HttpMethod method, String path) {
		return MockMvcRequestBuilders.request(method, path);
	}

}
