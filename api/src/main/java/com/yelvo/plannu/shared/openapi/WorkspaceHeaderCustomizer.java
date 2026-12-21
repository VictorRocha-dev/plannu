package com.yelvo.plannu.shared.openapi;

import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.media.StringSchema;
import io.swagger.v3.oas.models.parameters.HeaderParameter;
import java.util.List;
import org.springdoc.core.customizers.OperationCustomizer;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;

/**
 * Documents the optional X-Workspace-Id header on every operation, so controllers never repeat it.
 * Every operation is authenticated and runs in one workspace (see the identity module).
 */
@Component
class WorkspaceHeaderCustomizer implements OperationCustomizer {

	static final String HEADER = "X-Workspace-Id";

	@Override
	public Operation customize(Operation operation, HandlerMethod handlerMethod) {
		boolean documented = operation.getParameters() != null
			&& operation.getParameters().stream().anyMatch(p -> HEADER.equalsIgnoreCase(p.getName()));
		if (!documented) {
			operation.addParametersItem(new HeaderParameter()
				.name(HEADER)
				.required(false)
				.description("Workspace to work in (a UUID). Defaults to the user's personal workspace.")
				.schema(new StringSchema().format("uuid")));
		}
		return operation;
	}

}
