package com.yelvo.plannu.accounts.internal.controllers;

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
class AccountEndpointTests {

	@Autowired
	private MockMvc mvc;
	@Autowired
	private ObjectMapper json;

	private ApiTestSupport user() {
		return new ApiTestSupport(mvc, json);
	}

	@Test
	void createReturns201WithLocationAndDefaults() throws Exception {
		ApiTestSupport api = user();

		var result = api.call(HttpMethod.POST, "/accounts", Map.of("name", "  Nubank  "))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.name").value("Nubank"))
			.andExpect(jsonPath("$.kind").value("CHECKING"))
			.andExpect(jsonPath("$.includeInTotal").value(true))
			.andExpect(jsonPath("$.archived").value(false))
			.andExpect(jsonPath("$.position").value(1))
			.andExpect(jsonPath("$.balanceCents").value(0))
			.andReturn();

		String id = json.readTree(result.getResponse().getContentAsString()).at("/id").asText();
		assertThat(result.getResponse().getHeader("Location")).isEqualTo("/accounts/" + id);
		api.call(HttpMethod.GET, "/accounts/" + id).andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Nubank"));
	}

	@Test
	void positionsGrowAndListIsOrderedWithArchivedHiddenByDefault() throws Exception {
		ApiTestSupport api = user();
		String first = api.create("/accounts", Map.of("name", "B"));
		api.create("/accounts", Map.of("name", "A"));
		String third = api.create("/accounts", Map.of("name", "C"));
		api.call(HttpMethod.PATCH, "/accounts/" + first, Map.of("archived", true)).andExpect(status().isOk());

		api.call(HttpMethod.GET, "/accounts")
			.andExpect(jsonPath("$.length()").value(2))
			.andExpect(jsonPath("$[0].name").value("A"))
			.andExpect(jsonPath("$[1].id").value(third));
		api.call(HttpMethod.GET, "/accounts?includeArchived=true")
			.andExpect(jsonPath("$.length()").value(3))
			.andExpect(jsonPath("$[2].id").value(first))
			.andExpect(jsonPath("$[2].archived").value(true));
	}

	@Test
	void blankNameIsRejectedWithTheOldMessageAndFieldErrors() throws Exception {
		user().call(HttpMethod.POST, "/accounts", Map.of("name", "   "))
			.andExpect(status().isBadRequest())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.errors[0].field").value("name"))
			.andExpect(jsonPath("$.errors[0].message").value("Informe o nome da conta."));
	}

	@Test
	void malformedInputIsRejected() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "x", "kind", "BITCOIN")).andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "x".repeat(201))).andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "x", "initialBalanceCents", 10_000_000_000_001L))
			.andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/accounts/not-a-uuid").andExpect(status().isBadRequest());
	}

	@Test
	void putReplacesDataAndKeepsArchivedAndPosition() throws Exception {
		ApiTestSupport api = user();
		String id = api.create("/accounts", Map.of("name", "Old", "kind", "SAVINGS", "includeInTotal", false));
		api.call(HttpMethod.PATCH, "/accounts/" + id, Map.of("archived", true));

		// kind omitted goes back to CHECKING and includeInTotal to true, as the old action did
		api.call(HttpMethod.PUT, "/accounts/" + id, Map.of("name", "New", "institution", "Itaú", "color", "ff0000"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.name").value("New"))
			.andExpect(jsonPath("$.institution").value("Itaú"))
			.andExpect(jsonPath("$.kind").value("CHECKING"))
			.andExpect(jsonPath("$.includeInTotal").value(true))
			.andExpect(jsonPath("$.archived").value(true))
			.andExpect(jsonPath("$.position").value(1));
	}

	@Test
	void patchChangesInTotalAndNeedsAtLeastOneField() throws Exception {
		ApiTestSupport api = user();
		String id = api.create("/accounts", Map.of("name", "A"));

		api.call(HttpMethod.PATCH, "/accounts/" + id, Map.of("inTotal", false))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.includeInTotal").value(false))
			.andExpect(jsonPath("$.archived").value(false));
		api.call(HttpMethod.PATCH, "/accounts/" + id, "{}").andExpect(status().isBadRequest());
	}

	@Test
	void deleteRemovesTheAccountAndUnlinksTheCardsItPaid() throws Exception {
		ApiTestSupport api = user();
		String account = api.create("/accounts", Map.of("name", "Pays"));
		String card = api.create("/cards", Map.of("name", "Visa", "limitCents", 100, "closingDay", 5, "dueDay", 12,
			"paymentAccountId", account));

		api.call(HttpMethod.DELETE, "/accounts/" + account).andExpect(status().isNoContent());

		api.call(HttpMethod.GET, "/accounts/" + account).andExpect(status().isNotFound());
		api.call(HttpMethod.GET, "/cards/" + card)
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.paymentAccountId").doesNotExist());
	}

	@Test
	void unknownAccountIsNotFoundAsProblemJson() throws Exception {
		ApiTestSupport api = user();
		String missing = "/accounts/" + UUID.randomUUID();
		api.call(HttpMethod.GET, missing)
			.andExpect(status().isNotFound())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.detail").value("Conta não encontrada."));
		api.call(HttpMethod.PUT, missing, Map.of("name", "x")).andExpect(status().isNotFound());
		api.call(HttpMethod.PATCH, missing, Map.of("archived", true)).andExpect(status().isNotFound());
		api.call(HttpMethod.DELETE, missing).andExpect(status().isNotFound());
	}

	@Test
	void workspaceCannotReadUpdateOrDeleteAnotherWorkspacesAccount() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport intruder = user();
		String id = owner.create("/accounts", Map.of("name", "Private"));
		String path = "/accounts/" + id;

		intruder.call(HttpMethod.GET, path).andExpect(status().isNotFound());
		intruder.call(HttpMethod.PUT, path, Map.of("name", "Hacked")).andExpect(status().isNotFound());
		intruder.call(HttpMethod.PATCH, path, Map.of("archived", true)).andExpect(status().isNotFound());
		intruder.call(HttpMethod.DELETE, path).andExpect(status().isNotFound());
		intruder.call(HttpMethod.GET, "/accounts").andExpect(jsonPath("$.length()").value(0));

		owner.call(HttpMethod.GET, path)
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.name").value("Private"))
			.andExpect(jsonPath("$.archived").value(false));
	}

}
