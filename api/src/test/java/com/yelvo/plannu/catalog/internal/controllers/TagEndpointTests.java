package com.yelvo.plannu.catalog.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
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
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class TagEndpointTests {

	@Autowired
	private MockMvc mvc;
	@Autowired
	private ObjectMapper json;

	private ApiTestSupport user() {
		return new ApiTestSupport(mvc, json);
	}

	@Test
	void createRenameListAndDelete() throws Exception {
		ApiTestSupport api = user();

		var created = api.call(HttpMethod.POST, "/tags", Map.of("name", "  viagem "))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.name").value("viagem"))
			.andExpect(jsonPath("$.usage").value(0))
			.andReturn();
		String id = json.readTree(created.getResponse().getContentAsString()).at("/id").asText();
		assertThat(created.getResponse().getHeader("Location")).isEqualTo("/tags/" + id);
		api.create("/tags", Map.of("name", "Alimentação"));
		api.create("/tags", Map.of("name", "casa"));

		api.call(HttpMethod.PUT, "/tags/" + id, Map.of("name", "Viagem"))
			.andExpect(jsonPath("$.name").value("Viagem"));
		// ordered by name, ignoring case
		api.call(HttpMethod.GET, "/tags")
			.andExpect(jsonPath("$[0].name").value("Alimentação"))
			.andExpect(jsonPath("$[1].name").value("casa"))
			.andExpect(jsonPath("$[2].name").value("Viagem"));
		api.call(HttpMethod.GET, "/tags/" + id).andExpect(status().isOk());

		api.call(HttpMethod.DELETE, "/tags/" + id).andExpect(status().isNoContent());
		api.call(HttpMethod.GET, "/tags/" + id).andExpect(status().isNotFound());
	}

	@Test
	void duplicateNamesAreConflictsIgnoringCase() throws Exception {
		ApiTestSupport api = user();
		String id = api.create("/tags", Map.of("name", "Mercado"));
		String other = api.create("/tags", Map.of("name", "Feira"));

		api.call(HttpMethod.POST, "/tags", Map.of("name", " mercado "))
			.andExpect(status().isConflict())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.detail").value("Já existe uma tag com esse nome."));
		api.call(HttpMethod.PUT, "/tags/" + other, Map.of("name", "MERCADO")).andExpect(status().isConflict());
		// renaming a tag to its own name in another case is not a clash
		api.call(HttpMethod.PUT, "/tags/" + id, Map.of("name", "MERCADO")).andExpect(status().isOk());
	}

	@Test
	void sameNameIsAllowedInAnotherWorkspace() throws Exception {
		user().create("/tags", Map.of("name", "Shared"));
		user().call(HttpMethod.POST, "/tags", Map.of("name", "Shared")).andExpect(status().isCreated());
	}

	@Test
	void invalidNamesAreRejected() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/tags", Map.of("name", " "))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].message").value("Informe o nome da tag."));
		api.call(HttpMethod.POST, "/tags", Map.of("name", "x".repeat(61))).andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/tags", "{}").andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/tags", "not json").andExpect(status().isBadRequest());
	}

	@Test
	void unknownTagIsNotFound() throws Exception {
		ApiTestSupport api = user();
		String missing = "/tags/" + UUID.randomUUID();
		api.call(HttpMethod.GET, missing).andExpect(status().isNotFound()).andExpect(jsonPath("$.detail").value("Tag não encontrada."));
		api.call(HttpMethod.PUT, missing, Map.of("name", "x")).andExpect(status().isNotFound());
		api.call(HttpMethod.DELETE, missing).andExpect(status().isNotFound());
	}

	@Test
	void workspaceCannotReadRenameOrDeleteAnotherWorkspacesTag() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport intruder = user();
		String path = "/tags/" + owner.create("/tags", Map.of("name", "Private"));

		intruder.call(HttpMethod.GET, path).andExpect(status().isNotFound());
		intruder.call(HttpMethod.PUT, path, Map.of("name", "Hacked")).andExpect(status().isNotFound());
		intruder.call(HttpMethod.DELETE, path).andExpect(status().isNotFound());
		intruder.call(HttpMethod.GET, "/tags").andExpect(jsonPath("$.length()").value(0));
		owner.call(HttpMethod.GET, path).andExpect(jsonPath("$.name").value("Private"));
	}

}
