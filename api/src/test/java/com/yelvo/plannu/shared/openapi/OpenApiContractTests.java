package com.yelvo.plannu.shared.openapi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.yelvo.plannu.TestcontainersConfiguration;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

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
	@Autowired
	private ObjectMapper json;
	@Autowired
	@org.springframework.beans.factory.annotation.Qualifier("requestMappingHandlerMapping")
	private org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping handlers;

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

	@Test
	void everyOperationHasAUniqueReadableId() throws Exception {
		JsonNode paths = json.readTree(mvc.perform(get("/v3/api-docs")).andReturn().getResponse().getContentAsString()).at("/paths");
		List<String> ids = new ArrayList<>();
		paths.forEach(path -> path.forEach(operation -> ids.add(operation.at("/operationId").asText())));

		assertThat(ids).hasSizeGreaterThan(20).doesNotHaveDuplicates();
		assertThat(ids).allSatisfy(id -> assertThat(id).as("operationId %s", id).matches("[a-z][A-Za-z0-9]*").doesNotMatch(".*_\\d+"));
	}

	@Test
	void responsesListEveryFieldAsRequiredAndRequestsOnlyTheMandatoryOnes() throws Exception {
		JsonNode schemas = json.readTree(mvc.perform(get("/v3/api-docs")).andReturn().getResponse().getContentAsString())
			.at("/components/schemas");

		JsonNode account = schemas.get("AccountResponse");
		// Two classes with one simple name would be merged into one schema: each keeps a schema of its own.
		assertThat(account.at("/properties/kind").isMissingNode()).isFalse();
		assertThat(schemas.get("ReserveAccountResponse")).isNotNull();
		assertThat(schemas.get("StatementPreviewRow").at("/properties/line").isMissingNode()).isFalse();
		assertThat(schemas.get("StatementCommitRow").at("/properties/importKey").isMissingNode()).isFalse();
		List<String> required = new ArrayList<>();
		account.get("required").forEach(n -> required.add(n.asText()));
		assertThat(required).containsExactlyInAnyOrderElementsOf(iterate(account.get("properties").propertyNames()));
		// A nullable field is still there (required) and says it can be null.
		assertThat(account.at("/properties/institution/type").toString()).contains("null");
		// A partial update names no field as mandatory.
		assertThat(schemas.get("TransactionPatchRequest").has("required")).isFalse();
		// Request bodies are not marked wholesale.
		JsonNode request = schemas.get("AccountRequest");
		assertThat(request.path("required").size()).isLessThan(request.get("properties").size());
	}

	@Test
	void everySuccessfulJsonResponseHasASchema() throws Exception {
		JsonNode paths = json.readTree(mvc.perform(get("/v3/api-docs")).andReturn().getResponse().getContentAsString()).at("/paths");
		List<String> without = new ArrayList<>();
		paths.propertyStream().forEach(path -> path.getValue().propertyStream().forEach(op -> {
			JsonNode responses = op.getValue().path("responses");
			boolean documented = false;
			for (var response : responses.properties()) {
				if (!response.getKey().startsWith("2") || response.getKey().equals("204")) {
					continue;
				}
				documented = true;
				JsonNode content = response.getValue().path("content");
				if (content.isEmpty() && returnsBody(op.getValue().path("operationId").asText())
					&& !op.getValue().path("operationId").asText().equals("fileAttachment")) {
					without.add(op.getKey() + " " + path.getKey() + " " + response.getKey() + " has no content");
				}
				content.propertyStream().filter(c -> c.getKey().contains("json") && c.getValue().path("schema").isMissingNode())
					.forEach(c -> without.add(op.getKey() + " " + path.getKey() + " " + response.getKey()));
			}
			if (!documented && returnsBody(op.getValue().path("operationId").asText())) {
				without.add(op.getKey() + " " + path.getKey() + " has no 2xx response");
			}
		}));
		assertThat(without).as("successful responses without a schema").isEmpty();
	}

	/** Operations that answer with a body: their handler does not return void. */
	private boolean returnsBody(String operationId) {
		return handlers.getHandlerMethods().values().stream()
			.filter(h -> OperationIdCustomizer.idOf(h.getBeanType().getSimpleName(), h.getMethod().getName()).equals(operationId))
			.anyMatch(h -> h.getMethod().getReturnType() != void.class);
	}

	@Test
	void noTwoJavaTypesShareASchemaName() {
		java.util.Map<String, java.util.Set<Class<?>>> byName = new java.util.TreeMap<>();
		handlers.getHandlerMethods().values().forEach(h -> {
			collect(org.springframework.core.ResolvableType.forMethodReturnType(h.getMethod()), byName, new java.util.HashSet<>());
			for (var parameter : h.getMethodParameters()) {
				collect(org.springframework.core.ResolvableType.forMethodParameter(parameter), byName, new java.util.HashSet<>());
			}
		});
		var clashes = byName.entrySet().stream().filter(e -> e.getValue().size() > 1).toList();
		assertThat(clashes).as("schema names used by more than one type: give one of them @Schema(name = ...)").isEmpty();
	}

	/** The named types the API exposes: records, enums and the types inside them. */
	private static void collect(org.springframework.core.ResolvableType type, java.util.Map<String, java.util.Set<Class<?>>> into,
			java.util.Set<Class<?>> seen) {
		for (var generic : type.getGenerics()) {
			collect(generic, into, seen);
		}
		if (type.isArray()) {
			collect(type.getComponentType(), into, seen);
		}
		Class<?> raw = type.resolve();
		if (raw == null || !raw.getPackageName().startsWith("com.yelvo.plannu") || !seen.add(raw)) {
			return;
		}
		var named = raw.getAnnotation(io.swagger.v3.oas.annotations.media.Schema.class);
		String name = named != null && !named.name().isEmpty() ? named.name() : raw.getSimpleName();
		into.computeIfAbsent(name, k -> new java.util.HashSet<>()).add(raw);
		if (raw.isRecord()) {
			for (var component : raw.getRecordComponents()) {
				collect(org.springframework.core.ResolvableType.forType(component.getGenericType()), into, seen);
			}
		}
	}

	private static List<String> iterate(Iterable<String> names) {
		List<String> out = new ArrayList<>();
		names.forEach(out::add);
		return out;
	}

	private static void write(String yaml) throws IOException {
		Files.createDirectories(CONTRACT.getParent());
		Files.writeString(CONTRACT, yaml, StandardCharsets.UTF_8);
	}

}
