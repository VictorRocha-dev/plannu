package com.yelvo.plannu.agenda.internal.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.mcp.McpTestBase;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class AgendaToolsTests extends McpTestBase {

	@Test
	void appointmentsAreCreatedListedMarkedDoneChangedAndDeleted() throws Exception {
		McpUser user = newUser();
		String id = user.id("agenda_save", Map.of("title", "Dentista", "date", "2026-06-01", "time", "14:30", "repeat", "WEEKLY", "location", "Centro"));

		JsonNode listed = user.call("agenda_list", Map.of("from", "2026-06-01", "to", "2026-06-20"));
		assertThat(listed.size()).isEqualTo(3);
		assertThat(listed.get(1).path("occurrenceDate").asText()).isEqualTo("2026-06-08");

		user.call("agenda_mark_done", Map.of("id", id, "occurrenceDate", "2026-06-08", "done", true));
		assertThat(user.call("agenda_list", Map.of("from", "2026-06-01", "to", "2026-06-20")).get(1).path("done").asBoolean()).isTrue();

		JsonNode changed = user.call("agenda_save", Map.of("id", id, "time", "09:00"));
		assertThat(changed.path("title").asText()).isEqualTo("Dentista");
		assertThat(changed.path("time").asText()).isEqualTo("09:00");
		assertThat(user.fail("agenda_save", Map.of("id", "00000000-0000-0000-0000-000000000009", "title", "x")).path("status").asInt()).isEqualTo(404);
		assertThat(user.fail("agenda_save", Map.of("title", "Sem hora", "date", "2026-06-01", "time", "25:99")).path("errors").get(0).path("message").asText())
			.isEqualTo("Hora inválida.");
		assertThat(user.fail("agenda_list", Map.of("from", "2026-06-10", "to", "2026-06-01")).path("status").asInt()).isEqualTo(400);

		user.call("agenda_delete", Map.of("id", id));
		assertThat(user.call("agenda_list", Map.of("from", "2026-06-01", "to", "2026-06-20")).size()).isZero();
		assertThat(user.fail("agenda_delete", Map.of("id", id)).path("status").asInt()).isEqualTo(404);
	}

	@Test
	void anotherPersonDoesNotSeeMyAppointments() throws Exception {
		McpUser mine = newUser();
		McpUser theirs = newUser();
		String id = mine.id("agenda_save", Map.of("title", "Privado", "date", "2026-06-01", "time", "10:00"));

		assertThat(theirs.call("agenda_list", Map.of("from", "2026-06-01", "to", "2026-06-30")).size()).isZero();
		assertThat(theirs.fail("agenda_delete", Map.of("id", id)).path("status").asInt()).isEqualTo(404);
		assertThat(theirs.fail("agenda_mark_done", Map.of("id", id, "occurrenceDate", "2026-06-01", "done", true)).path("status").asInt()).isEqualTo(404);
	}

}
