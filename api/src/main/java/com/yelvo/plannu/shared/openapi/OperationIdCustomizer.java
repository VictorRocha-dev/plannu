package com.yelvo.plannu.shared.openapi;

import io.swagger.v3.oas.models.Operation;
import java.util.Locale;
import org.springdoc.core.customizers.OperationCustomizer;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;

/**
 * Gives every operation a stable, readable id made of the method and the controller it lives in ({@code listAccount},
 * {@code getTransaction}), instead of springdoc's numbered fallbacks ({@code list_7}) that change whenever an endpoint is
 * added. Generated clients name their functions after it. A method that already names its subject
 * ({@code createAccount} in the account controller) is kept as it is. A contract test fails on ids that repeat or end in a number.
 */
@Component
class OperationIdCustomizer implements OperationCustomizer {

	@Override
	public Operation customize(Operation operation, HandlerMethod handlerMethod) {
		operation.setOperationId(idOf(handlerMethod.getBeanType().getSimpleName(), handlerMethod.getMethod().getName()));
		return operation;
	}

	static String idOf(String controller, String method) {
		String subject = controller.endsWith("Controller") ? controller.substring(0, controller.length() - "Controller".length()) : controller;
		return method.toLowerCase(Locale.ROOT).contains(subject.toLowerCase(Locale.ROOT)) ? method : method + subject;
	}

}
