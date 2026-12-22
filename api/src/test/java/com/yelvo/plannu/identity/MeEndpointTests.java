package com.yelvo.plannu.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.identity.internal.IdentityTestSupport;
import com.yelvo.plannu.identity.internal.services.RequestIdentityContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.yelvo.plannu.TestcontainersConfiguration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MeEndpointTests {

	@Autowired
	private MockMvc mvc;
	@Autowired
	private PostgreSQLContainer postgres;
	@Autowired
	private ObjectMapper json;

	private static RequestPostProcessor token(String subject) {
		return jwt().jwt(j -> j.subject(subject).claim("email", subject + "@example.com").claim("name", "Name " + subject));
	}

	private JsonNode me(String subject, String workspaceHeader) throws Exception {
		var request = get("/me").with(token(subject));
		if (workspaceHeader != null) {
			request.header("X-Workspace-Id", workspaceHeader);
		}
		MvcResult result = mvc.perform(request).andExpect(status().isOk()).andReturn();
		return json.readTree(result.getResponse().getContentAsString());
	}

	private long count(String table, String condition) throws Exception {
		return IdentityTestSupport.count(postgres, "SELECT count(*) FROM " + table + " WHERE true " + condition);
	}

	@Test
	void firstCallCreatesUserAndPersonalWorkspaceOnce() throws Exception {
		String subject = "first-" + UUID.randomUUID();

		JsonNode first = me(subject, null);
		JsonNode second = me(subject, null);

		assertThat(first.at("/email").asText()).isEqualTo(subject + "@example.com");
		assertThat(first.at("/name").asText()).isEqualTo("Name " + subject);
		assertThat(first.at("/workspace/role").asText()).isEqualTo("OWNER");
		assertThat(first.at("/workspace/name").asText()).isEqualTo("Pessoal");
		assertThat(second).isEqualTo(first);
		assertThat(count("users", "AND keycloak_subject = '" + subject + "'")).isEqualTo(1);
	}

	@Test
	void twoConcurrentFirstCallsCreateOneUserAndOneWorkspace() throws Exception {
		String subject = "race-" + UUID.randomUUID();
		CountDownLatch start = new CountDownLatch(1);
		Callable<JsonNode> call = () -> {
			start.await();
			return me(subject, null);
		};
		try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
			List<Future<JsonNode>> calls = List.of(pool.submit(call), pool.submit(call));
			start.countDown();
			assertThat(calls.get(0).get()).isEqualTo(calls.get(1).get());
		}
		assertThat(count("users", "AND keycloak_subject = '" + subject + "'")).isEqualTo(1);
		assertThat(IdentityTestSupport.count(postgres, "SELECT count(*) FROM workspace_members m JOIN users u ON u.id = m.user_id "
			+ "WHERE u.keycloak_subject = '" + subject + "'")).isEqualTo(1);
	}

	@Test
	void foreignWorkspaceIsForbiddenAsProblemJson() throws Exception {
		String workspaceOfOther = me("other-" + UUID.randomUUID(), null).at("/workspace/id").asText();

		mvc.perform(get("/me").with(token("intruder-" + UUID.randomUUID())).header("X-Workspace-Id", workspaceOfOther))
			.andExpect(status().isForbidden())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.title").value("Workspace access denied"));
	}

	@Test
	void unknownWorkspaceIsForbiddenAndMalformedIsBadRequest() throws Exception {
		mvc.perform(get("/me").with(token("u-" + UUID.randomUUID())).header("X-Workspace-Id", UUID.randomUUID().toString()))
			.andExpect(status().isForbidden());
		mvc.perform(get("/me").with(token("u-" + UUID.randomUUID())).header("X-Workspace-Id", "not-a-uuid"))
			.andExpect(status().isBadRequest())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
	}

	@Test
	void aTokenWithNoSubjectEmailOrUsernameIsUnauthorizedNotAServerError() throws Exception {
		mvc.perform(get("/me").with(jwt().jwt(j -> j.claims(claims -> {
				claims.remove("sub");
				claims.put("scope", "openid");
			}))))
			.andExpect(status().isUnauthorized())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(header().string("WWW-Authenticate", org.hamcrest.Matchers.startsWith("Bearer")))
			.andExpect(jsonPath("$.title").value("Invalid token"));
	}

	@Test
	void onlyHealthIsExposedOverHttp() throws Exception {
		mvc.perform(get("/actuator/health")).andExpect(status().isOk());
		mvc.perform(get("/actuator/modulith").with(token("ops-" + UUID.randomUUID()))).andExpect(status().isNotFound());
	}

	@Test
	void memberCanSwitchToTheSharedWorkspaceWithTheirRole() throws Exception {
		String ownerSubject = "owner-" + UUID.randomUUID();
		String guestSubject = "guest-" + UUID.randomUUID();
		String shared = me(ownerSubject, null).at("/workspace/id").asText();
		String guestId = me(guestSubject, null).at("/userId").asText();
		IdentityTestSupport.execute(postgres,
			"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('" + shared + "', '" + guestId + "', 'MEMBER')");

		JsonNode inShared = me(guestSubject, shared);

		assertThat(inShared.at("/workspace/id").asText()).isEqualTo(shared);
		assertThat(inShared.at("/workspace/role").asText()).isEqualTo("MEMBER");
		assertThat(inShared.at("/userId").asText()).isEqualTo(guestId);
	}

	@Test
	void tokenWithOnlyASubjectStillWorks() throws Exception {
		String subject = "bare-" + UUID.randomUUID();

		mvc.perform(get("/me").with(jwt().jwt(j -> j.subject(subject))))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.email").value(subject));
	}

	@Test
	void requiresAToken() throws Exception {
		mvc.perform(get("/me")).andExpect(status().isUnauthorized());
	}

	@Test
	void currentWorkspaceIsEmptyOutsideARequest(@Autowired RequestIdentityContext context) {
		assertThat(context.find()).isEmpty();
		assertThat(context.user()).isEmpty();
		org.assertj.core.api.Assertions.assertThatThrownBy(context::require).isInstanceOf(IllegalStateException.class);
	}

}
