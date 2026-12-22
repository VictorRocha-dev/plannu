package com.yelvo.plannu.shared.openapi;

import io.swagger.v3.core.converter.AnnotatedType;
import io.swagger.v3.core.converter.ModelConverters;
import io.swagger.v3.core.converter.ResolvedSchema;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.responses.ApiResponses;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springdoc.core.customizers.OperationCustomizer;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.method.HandlerMethod;

/**
 * Keeps the success response of an operation in the contract. springdoc describes the 200 of a method from its return type,
 * but drops it as soon as the controller declares some other response (a 204 alone does not count: the 200 is still missing) with {@code @ApiResponse} (the 400 and 404 many controllers
 * declare at class level): the operation then has no success response and a generated client gets no type for the answer.
 * Here the missing one is rebuilt from the return type, with the same schema converters springdoc uses, and the schemas it
 * needs are added to the components. After that, every response schema is marked as required (see ResponseRequiredCustomizer).
 */
@Component
class SuccessResponseCustomizer implements OperationCustomizer, OpenApiCustomizer {

	private final Map<String, Schema> referenced = new ConcurrentHashMap<>();

	@Override
	public Operation customize(Operation operation, HandlerMethod handlerMethod) {
		ApiResponses responses = operation.getResponses() == null ? new ApiResponses() : operation.getResponses();
		operation.setResponses(responses);
		Type type = bodyType(handlerMethod.getMethod().getGenericReturnType());
		if (type == null || responses.keySet().stream().anyMatch(code -> code.startsWith("2") && !code.equals("204"))) {
			return operation;
		}
		ResolvedSchema resolved = ModelConverters.getInstance(true).resolveAsResolvedSchema(new AnnotatedType(type).resolveAsRef(true));
		referenced.putAll(resolved.referencedSchemas == null ? Map.of() : resolved.referencedSchemas);
		ResponseStatus status = handlerMethod.getMethod().getAnnotation(ResponseStatus.class);
		HttpStatus code = status == null ? HttpStatus.OK : status.code();
		responses.addApiResponse(String.valueOf(code.value()), new ApiResponse().description(code.getReasonPhrase())
			.content(new Content().addMediaType("application/json", new MediaType().schema(resolved.schema))));
		return operation;
	}

	@Override
	public void customise(OpenAPI openApi) {
		referenced.forEach((name, schema) -> openApi.getComponents().getSchemas().putIfAbsent(name, schema));
		ResponseRequiredCustomizer.markRequired(openApi);
	}

	/** The type of the body a method answers with, or null when there is none. */
	private static Type bodyType(Type returned) {
		Type type = returned;
		if (type instanceof ParameterizedType parameterized && parameterized.getRawType() == ResponseEntity.class) {
			type = parameterized.getActualTypeArguments()[0];
		}
		return type == void.class || type == Void.class || type == Object.class || type == byte[].class || type instanceof java.lang.reflect.WildcardType
			? null : type;
	}

}
