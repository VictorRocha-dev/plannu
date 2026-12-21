package com.yelvo.plannu.shared.openapi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.yelvo.plannu.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class WorkspaceHeaderTests {

	@Autowired
	private MockMvc mvc;
	@Autowired
	private ObjectMapper json;

	@Test
	void everyOperationDocumentsTheWorkspaceHeaderExactlyOnce() throws Exception {
		JsonNode paths = json.readTree(mvc.perform(get("/v3/api-docs")).andReturn().getResponse().getContentAsString())
			.at("/paths");

		int operations = 0;
		for (JsonNode path : paths) {
			for (JsonNode operation : path) {
				operations++;
				long headers = operation.at("/parameters").valueStream()
					.filter(p -> "X-Workspace-Id".equals(p.at("/name").asText()) && "header".equals(p.at("/in").asText()))
					.count();
				assertThat(headers).as("X-Workspace-Id on %s", operation.at("/operationId").asText()).isEqualTo(1);
			}
		}
		assertThat(operations).isGreaterThan(20);
	}

}
