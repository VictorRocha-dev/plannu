package com.yelvo.plannu.mcp;

import java.util.List;

/**
 * A tool argument that cannot be used (a month that is not YYYY-MM, a list that is too long): answered as a tool error with
 * the field and the Portuguese message, like a 400 of the API.
 */
public class ToolInputException extends RuntimeException {

	private final transient List<Field> fields;

	public record Field(String field, String message) {
	}

	private ToolInputException(List<Field> fields) {
		super(fields.isEmpty() ? "Dados inválidos." : fields.get(0).message());
		this.fields = fields;
	}

	public static ToolInputException of(String field, String message) {
		return new ToolInputException(List.of(new Field(field, message)));
	}

	public List<Field> fields() {
		return fields;
	}

}
