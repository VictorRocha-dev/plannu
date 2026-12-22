package com.yelvo.plannu.mcp.internal;

import com.yelvo.plannu.mcp.ToolInputException;
import com.yelvo.plannu.shared.web.FieldProblem;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.http.ProblemDetail;
import org.springframework.stereotype.Component;
import org.springframework.web.ErrorResponseException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Turns what a service answers into what an assistant reads: compact JSON text (no nulls, one line) where every
 * {@code somethingCents} field gets a {@code somethingFormatted} sibling ("R$ 1.234,56"), and errors in the one model of the
 * API: the Portuguese message, the field errors and, for a refused subscription, the machine-readable code.
 */
@Component
public class ToolResults {

	private static final String CENTS = "Cents";

	private final ObjectMapper json;

	ToolResults(ObjectMapper json) {
		this.json = json;
	}

	public CallToolResult success(Object value) {
		JsonNode tree = value == null ? json.createObjectNode().put("done", true) : json.valueToTree(value);
		return CallToolResult.builder().addTextContent(compact(tree).toString()).build();
	}

	public CallToolResult failure(ErrorResponseException e) {
		ProblemDetail problem = e.getBody();
		ObjectNode body = json.createObjectNode();
		body.put("error", problem.getDetail() == null ? ValidationMessages.INVALID_INPUT : problem.getDetail());
		body.put("status", e.getStatusCode().value());
		Map<String, Object> properties = problem.getProperties();
		if (properties != null) {
			if (properties.get("code") instanceof String code) {
				body.put("code", code);
			}
			if (properties.get("errors") instanceof List<?> errors) {
				ArrayNode array = body.putArray("errors");
				for (Object error : errors) {
					if (error instanceof FieldProblem field) {
						array.addObject().put("field", field.field()).put("message", field.message());
					}
				}
			}
		}
		return error(body);
	}

	public CallToolResult failure(ConstraintViolationException e) {
		List<FieldProblem> fields = new ArrayList<>();
		for (ConstraintViolation<?> violation : e.getConstraintViolations()) {
			fields.add(new FieldProblem(violation.getPropertyPath().toString(), violation.getMessage()));
		}
		fields.sort((a, b) -> a.field().compareTo(b.field()));
		return invalid(fields);
	}

	public CallToolResult failure(ToolInputException e) {
		return invalid(e.fields().stream().map(f -> new FieldProblem(f.field(), f.message())).toList());
	}

	public CallToolResult failure(int status, String message) {
		ObjectNode body = json.createObjectNode();
		body.put("error", message);
		body.put("status", status);
		return error(body);
	}

	private CallToolResult invalid(List<FieldProblem> fields) {
		ObjectNode body = json.createObjectNode();
		body.put("error", ValidationMessages.INVALID_INPUT);
		body.put("status", 400);
		ArrayNode array = body.putArray("errors");
		fields.forEach(f -> array.addObject().put("field", f.field()).put("message", f.message()));
		return error(body);
	}

	private static CallToolResult error(ObjectNode body) {
		return CallToolResult.builder().isError(true).addTextContent(body.toString()).build();
	}

	/** Drops nulls and adds the formatted twin of every amount in cents, all the way down. */
	private JsonNode compact(JsonNode node) {
		if (node instanceof ObjectNode object) {
			List<String> names = new ArrayList<>();
			object.propertyNames().forEach(names::add);
			for (String name : names) {
				JsonNode child = object.get(name);
				if (child.isNull()) {
					object.remove(name);
					continue;
				}
				compact(child);
				if (child.isIntegralNumber() && name.equals("cents")) {
					object.put("formatted", Money.format(child.asLong()));
				}
				else if (child.isIntegralNumber() && name.endsWith(CENTS)) {
					object.put(name.substring(0, name.length() - CENTS.length()) + "Formatted", Money.format(child.asLong()));
				}
			}
		}
		else if (node instanceof ArrayNode array) {
			array.forEach(this::compact);
		}
		return node;
	}

}
