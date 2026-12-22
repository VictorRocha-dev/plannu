package com.yelvo.plannu.shared.openapi;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The API always writes every field of a response (a value that is absent is a JSON null, and its schema says so), but springdoc
 * lists as required only what Bean Validation marks, which for a response is nothing: a generated client would then type every
 * field as optional. This marks all properties of the schemas that only responses use as required. Schemas that a request body
 * uses keep what their validation annotations say (a PATCH body has optional fields).
 * Called by {@link SuccessResponseCustomizer} once the schemas are all there; one rule for the whole contract, so records are not annotated one by one.
 */
final class ResponseRequiredCustomizer {

	private static final String REF_PREFIX = "#/components/schemas/";

	private ResponseRequiredCustomizer() {
	}

	static void markRequired(OpenAPI openApi) {
		Map<String, Schema> schemas = openApi.getComponents().getSchemas();
		Set<String> request = new HashSet<>();
		Set<String> response = new HashSet<>();
		openApi.getPaths().values().forEach(path -> path.readOperations().forEach(operation -> {
			if (operation.getRequestBody() != null) {
				collect(operation.getRequestBody().getContent(), schemas, request);
			}
			if (operation.getResponses() != null) {
				for (ApiResponse apiResponse : operation.getResponses().values()) {
					collect(apiResponse.getContent(), schemas, response);
				}
			}
		}));
		response.removeAll(request);
		for (String name : response) {
			Schema<?> schema = schemas.get(name);
			if (schema.getProperties() != null && !schema.getProperties().isEmpty()) {
				schema.setRequired(new ArrayList<>(schema.getProperties().keySet()));
			}
		}
	}

	private static void collect(Content content, Map<String, Schema> schemas, Set<String> into) {
		if (content != null) {
			content.values().forEach(media -> walk(media.getSchema(), schemas, into));
		}
	}

	/** Every named schema reachable from this one. */
	private static void walk(Schema<?> schema, Map<String, Schema> schemas, Set<String> into) {
		if (schema == null) {
			return;
		}
		String ref = schema.get$ref();
		if (ref != null && ref.startsWith(REF_PREFIX)) {
			String name = ref.substring(REF_PREFIX.length());
			if (into.add(name)) {
				walk(schemas.get(name), schemas, into);
			}
			return;
		}
		if (schema.getProperties() != null) {
			schema.getProperties().values().forEach(property -> walk(property, schemas, into));
		}
		walk(schema.getItems(), schemas, into);
		walk(schema.getAdditionalProperties() instanceof Schema<?> additional ? additional : null, schemas, into);
		for (List<Schema> group : java.util.Arrays.asList(schema.getAllOf(), schema.getOneOf(), schema.getAnyOf())) {
			if (group != null) {
				group.forEach(part -> walk(part, schemas, into));
			}
		}
	}

}
