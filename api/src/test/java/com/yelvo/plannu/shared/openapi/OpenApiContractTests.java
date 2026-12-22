package com.yelvo.plannu.shared.openapi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.yelvo.plannu.TestcontainersConfiguration;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Writes the OpenAPI document to contracts/openapi.yaml, the contract the web and native apps are built against.
 * CI fails when the committed file differs from what the code produces (run ./mvnw verify and commit the file).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class OpenApiContractTests {

	private static final Path CONTRACT = Path.of("..", "contracts", "openapi.yaml");

	@Autowired
	private MockMvc mvc;

	@Test
	void swaggerUiAndApiDocsArePublic() throws Exception {
		assertThat(mvc.perform(get("/swagger-ui/index.html"))
			.andReturn().getResponse().getStatus()).isEqualTo(200);
	}

	@Test
	void writesTheContractFile() throws Exception {
		String yaml = mvc.perform(get("/v3/api-docs.yaml"))
			.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

		assertThat(yaml).contains("title: Plannu API");
		write(yaml);
	}

	private static void write(String yaml) throws IOException {
		Files.createDirectories(CONTRACT.getParent());
		Files.writeString(CONTRACT, yaml, StandardCharsets.UTF_8);
	}

}
