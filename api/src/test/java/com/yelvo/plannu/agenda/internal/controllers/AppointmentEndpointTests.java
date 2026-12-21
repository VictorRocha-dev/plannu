package com.yelvo.plannu.agenda.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.ledger.internal.LedgerTestBase;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * Port of web/test/appointments.test.ts: saving, listing the occurrences and marking them as done.
 */
class AppointmentEndpointTests extends LedgerTestBase {

	private static Map<String, Object> appointment(String title, String date, String time, String repeat) {
		Map<String, Object> body = new HashMap<>();
		body.put("title", title);
		body.put("location", null);
		body.put("date", date);
		body.put("time", time);
		body.put("repeat", repeat);
		return body;
	}

	private List<String> list(ApiTestSupport api, String from, String to) throws Exception {
		JsonNode rows = json.readTree(api.call(HttpMethod.GET, "/appointments?from=" + from + "&to=" + to).andReturn().getResponse().getContentAsString());
		List<String> out = new ArrayList<>();
		rows.forEach(r -> out.add(r.get("title").asText() + "@" + r.get("occurrenceDate").asText() + (r.get("done").asBoolean() ? "!" : "")));
		return out;
	}

	@Test
	void createsTrimmingTheTextAndListsASingleAppointmentOnItsDay() throws Exception {
		ApiTestSupport api = user();
		Map<String, Object> body = appointment("  Dentista  ", "2026-12-18", "09:30", "NONE");
		body.put("location", "  Clínica  ");

		api.call(HttpMethod.POST, "/appointments", body).andExpect(status().isCreated())
			.andExpect(jsonPath("$.title").value("Dentista")).andExpect(jsonPath("$.location").value("Clínica"))
			.andExpect(jsonPath("$.time").value("09:30")).andExpect(jsonPath("$.repeat").value("NONE"));
		body.put("location", "   ");
		api.call(HttpMethod.POST, "/appointments", appointment("Outro", "2026-12-20", "08:00", "NONE")).andExpect(status().isCreated())
			.andExpect(jsonPath("$.location").isEmpty());

		assertThat(list(api, "2026-11-29", "2027-01-02")).containsExactly("Dentista@2026-12-18", "Outro@2026-12-20");
		assertThat(list(api, "2026-12-19", "2027-01-02")).containsExactly("Outro@2026-12-20");
	}

	@Test
	void listsTheOccurrencesOfASeriesOrderedByDayAndTime() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/appointments", appointment("Aula", "2026-12-04", "19:00", "WEEKLY")).andExpect(status().isCreated());
		api.call(HttpMethod.POST, "/appointments", appointment("Café", "2026-12-11", "08:00", "NONE")).andExpect(status().isCreated());
		api.call(HttpMethod.POST, "/appointments", appointment("Aluguel", "2026-10-31", "10:00", "MONTHLY")).andExpect(status().isCreated());
		api.call(HttpMethod.POST, "/appointments", appointment("Aniversário", "2028-02-29", "10:00", "YEARLY")).andExpect(status().isCreated());

		assertThat(list(api, "2026-12-01", "2026-12-31")).containsExactly("Aula@2026-12-04", "Café@2026-12-11", "Aula@2026-12-11",
			"Aula@2026-12-18", "Aula@2026-12-25", "Aluguel@2026-12-31");
		assertThat(list(api, "2029-02-01", "2029-03-01")).filteredOn(t -> !t.startsWith("Aula"))
			.containsExactly("Aluguel@2029-02-28", "Aniversário@2029-02-28");
	}

	@Test
	void marksOneOccurrenceAsDoneAndPendingAgainWithoutTouchingTheOthers() throws Exception {
		ApiTestSupport api = user();
		String id = api.create("/appointments", appointment("Aula", "2026-12-04", "19:00", "WEEKLY"));

		api.call(HttpMethod.PUT, "/appointments/" + id + "/occurrences/2026-12-11", Map.of("done", true)).andExpect(status().isNoContent());
		// Marking twice is the same as once.
		api.call(HttpMethod.PUT, "/appointments/" + id + "/occurrences/2026-12-11", Map.of("done", true)).andExpect(status().isNoContent());
		assertThat(list(api, "2026-12-01", "2026-12-20")).containsExactly("Aula@2026-12-04", "Aula@2026-12-11!", "Aula@2026-12-18");

		api.call(HttpMethod.PUT, "/appointments/" + id + "/occurrences/2026-12-11", Map.of("done", false)).andExpect(status().isNoContent());
		api.call(HttpMethod.PUT, "/appointments/" + id + "/occurrences/2026-12-11", Map.of("done", false)).andExpect(status().isNoContent());
		assertThat(list(api, "2026-12-01", "2026-12-20")).doesNotContain("Aula@2026-12-11!");

		api.call(HttpMethod.PUT, "/appointments/" + id + "/occurrences/2026-12-12", Map.of("done", true)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Este compromisso não acontece nessa data."));
		api.call(HttpMethod.PUT, "/appointments/" + id + "/occurrences/2026-12-11", "{}").andExpect(status().isBadRequest());
	}

	@Test
	void aSingleAppointmentCarriesItsDoneMarkWhenItsDateChangesAndASeriesDropsTheDatesItLost() throws Exception {
		ApiTestSupport api = user();
		String single = api.create("/appointments", appointment("Dentista", "2026-12-18", "09:30", "NONE"));
		api.call(HttpMethod.PUT, "/appointments/" + single + "/occurrences/2026-12-18", Map.of("done", true)).andExpect(status().isNoContent());
		api.call(HttpMethod.PUT, "/appointments/" + single, appointment("Dentista", "2026-12-22", "10:00", "NONE")).andExpect(status().isOk())
			.andExpect(jsonPath("$.time").value("10:00"));
		assertThat(list(api, "2026-12-01", "2026-12-31")).containsExactly("Dentista@2026-12-22!");

		String series = api.create("/appointments", appointment("Aula", "2026-12-04", "19:00", "WEEKLY"));
		api.call(HttpMethod.PUT, "/appointments/" + series + "/occurrences/2026-12-11", Map.of("done", true));
		api.call(HttpMethod.PUT, "/appointments/" + series + "/occurrences/2026-12-18", Map.of("done", true));
		// Same weekday, later start: the 11th stays, and moving it to the 5th drops both marks.
		api.call(HttpMethod.PUT, "/appointments/" + series, appointment("Aula", "2026-12-04", "20:00", "WEEKLY")).andExpect(status().isOk());
		assertThat(list(api, "2026-12-10", "2026-12-20")).containsExactly("Aula@2026-12-11!", "Aula@2026-12-18!");
		api.call(HttpMethod.PUT, "/appointments/" + series, appointment("Aula", "2026-12-05", "20:00", "WEEKLY")).andExpect(status().isOk());
		assertThat(list(api, "2026-12-10", "2026-12-20")).containsExactly("Aula@2026-12-12", "Aula@2026-12-19");
	}

	@Test
	void deletesTheWholeSeriesWithItsMarks() throws Exception {
		ApiTestSupport api = user();
		String id = api.create("/appointments", appointment("Aula", "2026-12-04", "19:00", "WEEKLY"));
		api.call(HttpMethod.PUT, "/appointments/" + id + "/occurrences/2026-12-11", Map.of("done", true));

		api.call(HttpMethod.DELETE, "/appointments/" + id).andExpect(status().isNoContent());

		assertThat(list(api, "2026-12-01", "2026-12-31")).isEmpty();
		api.call(HttpMethod.DELETE, "/appointments/" + id).andExpect(status().isNotFound());
		api.call(HttpMethod.PUT, "/appointments/" + id, appointment("Aula", "2026-12-04", "19:00", "NONE")).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.detail").value("Compromisso não encontrado."));
		api.call(HttpMethod.PUT, "/appointments/" + id + "/occurrences/2026-12-11", Map.of("done", true)).andExpect(status().isNotFound());
	}

	@Test
	void rejectsInvalidAppointmentsWithTheOldMessages() throws Exception {
		ApiTestSupport api = user();
		Map<String, Map<String, Object>> invalid = new LinkedHashMap<>();
		invalid.put("Informe o que é o compromisso.", appointment("   ", "2026-12-18", "09:30", "NONE"));
		invalid.put("Data inválida.", appointment("A", null, "09:30", "NONE"));
		invalid.put("Hora inválida.", appointment("A", "2026-12-18", "24:00", "NONE"));
		invalid.put("Repetição inválida.", appointment("A", "2026-12-18", "09:30", null));

		for (var entry : invalid.entrySet()) {
			api.call(HttpMethod.POST, "/appointments", entry.getValue()).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors[0].message").value(entry.getKey()));
		}
		api.call(HttpMethod.POST, "/appointments", appointment("A", "2026-12-18", "9:30", "NONE")).andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/appointments", appointment("A", "2026-12-18", "09:60", "NONE")).andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/appointments", appointment("A", "2026-12-18", "09:30", "DAILY")).andExpect(status().isBadRequest());
		assertThat(list(api, "2026-12-01", "2026-12-31")).isEmpty();
	}

	@Test
	void limitsThePeriodOfAListToAboutTwoYears() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/appointments?from=2026-01-01&to=2028-03-01").andExpect(status().isOk());
		api.call(HttpMethod.GET, "/appointments?from=2026-01-01&to=2028-04-01").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha um período de até dois anos."));
		api.call(HttpMethod.GET, "/appointments?from=2026-12-02&to=2026-12-01").andExpect(status().isBadRequest());
	}

	@Test
	void anotherWorkspaceCannotSeeOrChangeThisAppointment() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport stranger = user();
		String id = owner.create("/appointments", appointment("Dentista", "2026-12-18", "09:30", "WEEKLY"));

		assertThat(list(stranger, "2026-12-01", "2026-12-31")).isEmpty();
		stranger.call(HttpMethod.PUT, "/appointments/" + id, appointment("X", "2026-12-18", "09:30", "NONE")).andExpect(status().isNotFound());
		stranger.call(HttpMethod.PUT, "/appointments/" + id + "/occurrences/2026-12-18", Map.of("done", true)).andExpect(status().isNotFound());
		stranger.call(HttpMethod.DELETE, "/appointments/" + id).andExpect(status().isNotFound());

		assertThat(list(owner, "2026-12-01", "2026-12-31")).hasSize(2).allMatch(s -> s.startsWith("Dentista@") && !s.endsWith("!"));
	}

}
