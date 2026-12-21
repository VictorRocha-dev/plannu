package com.yelvo.plannu.accounts.internal.controllers;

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
class CardEndpointTests {

	@Autowired
	private MockMvc mvc;
	@Autowired
	private ObjectMapper json;

	private ApiTestSupport user() {
		return new ApiTestSupport(mvc, json);
	}

	private static Map<String, Object> card(String name, int closing, int due) {
		return Map.of("name", name, "limitCents", 500_000, "closingDay", closing, "dueDay", due);
	}

	@Test
	void createAndReadACardWithItsPaymentAccount() throws Exception {
		ApiTestSupport api = user();
		String account = api.create("/accounts", Map.of("name", "Checking"));

		var result = api.call(HttpMethod.POST, "/cards", Map.of("name", " Visa ", "institution", "Nu", "color", "8a05be",
				"limitCents", 500_000, "closingDay", 31, "dueDay", 1, "paymentAccountId", account))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.name").value("Visa"))
			.andExpect(jsonPath("$.limitCents").value(500_000))
			.andExpect(jsonPath("$.closingDay").value(31))
			.andExpect(jsonPath("$.dueDay").value(1))
			.andExpect(jsonPath("$.paymentAccountId").value(account))
			.andExpect(jsonPath("$.position").value(1))
			.andReturn();
		String id = json.readTree(result.getResponse().getContentAsString()).at("/id").asText();

		api.call(HttpMethod.GET, "/cards/" + id).andExpect(status().isOk()).andExpect(jsonPath("$.institution").value("Nu"));
		api.call(HttpMethod.GET, "/cards").andExpect(jsonPath("$.length()").value(1));
	}

	@Test
	void daysOutsideOneToThirtyOneAreRejectedWithTheOldMessage() throws Exception {
		ApiTestSupport api = user();
		for (Map<String, Object> bad : new Map[] { card("x", 0, 10), card("x", 10, 32), card("x", -1, 10) }) {
			api.call(HttpMethod.POST, "/cards", bad)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors[0].message").value("Dias de fechamento e vencimento entre 1 e 31."));
		}
		api.call(HttpMethod.POST, "/cards", Map.of("name", "x", "limitCents", 1)).andExpect(status().isBadRequest());
	}

	@Test
	void blankNameIsRejected() throws Exception {
		user().call(HttpMethod.POST, "/cards", card("  ", 5, 12))
			.andExpect(status().isBadRequest())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.errors[0].message").value("Informe o nome do cartão."));
	}

	@Test
	void paymentAccountMustExistInTheWorkspace() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport other = user();
		String foreignAccount = other.create("/accounts", Map.of("name", "Theirs"));

		for (String account : new String[] { UUID.randomUUID().toString(), foreignAccount }) {
			Map<String, Object> body = new java.util.HashMap<>(card("Visa", 5, 12));
			body.put("paymentAccountId", account);
			owner.call(HttpMethod.POST, "/cards", body)
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors[0].field").value("paymentAccountId"));
		}
	}

	@Test
	void putReplacesTheDataAndClearsThePaymentAccountWhenOmitted() throws Exception {
		ApiTestSupport api = user();
		String account = api.create("/accounts", Map.of("name", "Checking"));
		String id = api.create("/cards", Map.of("name", "Visa", "limitCents", 1, "closingDay", 5, "dueDay", 12,
			"paymentAccountId", account));

		api.call(HttpMethod.PUT, "/cards/" + id, card("Master", 8, 15))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.name").value("Master"))
			.andExpect(jsonPath("$.closingDay").value(8))
			.andExpect(jsonPath("$.paymentAccountId").doesNotExist())
			.andExpect(jsonPath("$.position").value(1));
	}

	@Test
	void archiveHidesFromTheDefaultListAndRestoreBringsItBack() throws Exception {
		ApiTestSupport api = user();
		String id = api.create("/cards", card("Visa", 5, 12));

		api.call(HttpMethod.PATCH, "/cards/" + id, Map.of("archived", true))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.archived").value(true));
		api.call(HttpMethod.GET, "/cards").andExpect(jsonPath("$.length()").value(0));
		api.call(HttpMethod.GET, "/cards?includeArchived=true").andExpect(jsonPath("$.length()").value(1));
		api.call(HttpMethod.PATCH, "/cards/" + id, Map.of("archived", false)).andExpect(jsonPath("$.archived").value(false));
		api.call(HttpMethod.PATCH, "/cards/" + id, "{}").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/cards").andExpect(jsonPath("$.length()").value(1));
	}

	@Test
	void workspaceCannotReadOrChangeAnotherWorkspacesCard() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport intruder = user();
		String path = "/cards/" + owner.create("/cards", card("Private", 5, 12));

		intruder.call(HttpMethod.GET, path).andExpect(status().isNotFound());
		intruder.call(HttpMethod.PUT, path, card("Hacked", 5, 12)).andExpect(status().isNotFound());
		intruder.call(HttpMethod.PATCH, path, Map.of("archived", true)).andExpect(status().isNotFound());
		intruder.call(HttpMethod.GET, "/cards?includeArchived=true").andExpect(jsonPath("$.length()").value(0));
		owner.call(HttpMethod.GET, path).andExpect(jsonPath("$.name").value("Private")).andExpect(jsonPath("$.archived").value(false));
	}

}
