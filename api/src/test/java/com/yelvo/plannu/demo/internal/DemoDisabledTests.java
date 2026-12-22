package com.yelvo.plannu.demo.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.TestcontainersConfiguration;
import com.yelvo.plannu.shared.demo.DemoCaller;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

/**
 * Off by default: a server that does not ask for the demo has no job, no example account, and a token of the demo client
 * opens nothing (it never becomes a normal account by being the same token with the switch off).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class DemoDisabledTests {

	@Autowired
	private MockMvc mvc;
	@Autowired
	private ObjectMapper json;
	@Autowired
	private ApplicationContext context;
	@Autowired
	private DemoCaller caller;

	@Test
	void theDemoIsOffUnlessSwitchedOn() {
		assertThat(caller.enabled()).isFalse();
		assertThat(context.getBeanNamesForType(com.yelvo.plannu.demo.internal.services.DemoAccountService.class)).hasSize(1);
		assertThat(context.containsBean("demoRefreshJob")).isFalse();
	}

	@Test
	void aTokenOfTheDemoClientOpensNothing() throws Exception {
		mvc.perform(get("/me").with(jwt().jwt(j -> j.subject(UUID.randomUUID().toString()).claim("azp", "plannu-demo").claim("email", "x@example.com"))))
			.andExpect(status().isUnauthorized());
		mvc.perform(get("/accounts").with(jwt().jwt(j -> j.subject(UUID.randomUUID().toString()).claim("azp", "plannu-demo"))))
			.andExpect(status().isUnauthorized());
	}

	@Test
	void everyoneElseKeepsWorking() throws Exception {
		ApiTestSupport person = new ApiTestSupport(mvc, json);
		person.call(HttpMethod.POST, "/accounts", java.util.Map.of("name", "Minha conta")).andExpect(status().isCreated());
	}

}
