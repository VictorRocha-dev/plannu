package com.yelvo.plannu.shared.web;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

/**
 * Error a module raises on purpose; ProblemDetailsAdvice renders it as application/problem+json (RFC 9457).
 * The detail is the text shown to the person.
 */
public class ProblemException extends ErrorResponseException {

	private ProblemException(HttpStatus status, String title, String detail, List<FieldProblem> errors) {
		super(status, problem(status, title, detail, errors), null);
	}

	/** 401 for a caller that sent no valid credentials of its own kind (the Asaas webhook token). */
	public static ProblemException unauthorized(String detail) {
		return new ProblemException(HttpStatus.UNAUTHORIZED, "Unauthorized", detail, List.of());
	}

	/** 402 with a machine-readable {@code code} next to the text: the subscription does not allow changing data. */
	public static ProblemException paymentRequired(String code, String detail) {
		ProblemException problem = new ProblemException(HttpStatus.PAYMENT_REQUIRED, "Payment required", detail, List.of());
		problem.getBody().setProperty("code", code);
		return problem;
	}

	/** Any status with a machine-readable {@code code} next to the text (card_refused, too_many_attempts, already_subscribed). */
	public static ProblemException coded(HttpStatus status, String code, String detail) {
		ProblemException problem = new ProblemException(status, status.getReasonPhrase(), detail, List.of());
		problem.getBody().setProperty("code", code);
		return problem;
	}

	/** 404: the id does not exist in the current workspace (rows of other workspaces are invisible, never 403). */
	public static ProblemException notFound(String detail) {
		return new ProblemException(HttpStatus.NOT_FOUND, "Not found", detail, List.of());
	}

	/** 409: the request conflicts with the current state (a duplicate name, a protected row). */
	public static ProblemException conflict(String detail) {
		return new ProblemException(HttpStatus.CONFLICT, "Conflict", detail, List.of());
	}

	/** 413: the body is larger than the endpoint accepts. */
	public static ProblemException tooLarge(String detail) {
		return new ProblemException(HttpStatus.CONTENT_TOO_LARGE, "Content too large", detail, List.of());
	}

	/** 503: a service the request depends on (a market data provider) is not answering; trying again later may work. */
	public static ProblemException unavailable(String detail) {
		return new ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "Service unavailable", detail, List.of());
	}

	/** 400 for a business rule on one field of the body or query. */
	public static ProblemException invalid(String field, String message) {
		return new ProblemException(HttpStatus.BAD_REQUEST, "Invalid request", message,
			List.of(new FieldProblem(field, message)));
	}

	/** 400 listing every wrong field of a body that is checked by hand, such as a batch of rows (the field says which row). */
	public static ProblemException invalid(List<FieldProblem> errors) {
		return new ProblemException(HttpStatus.BAD_REQUEST, "Invalid request", ValidationMessages.INVALID_INPUT, errors);
	}

	/** 400 for a business rule that is not about a single field. */
	public static ProblemException invalid(String message) {
		return new ProblemException(HttpStatus.BAD_REQUEST, "Invalid request", message, List.of());
	}

	private static ProblemDetail problem(HttpStatus status, String title, String detail, List<FieldProblem> errors) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
		problem.setTitle(title);
		if (!errors.isEmpty()) {
			problem.setProperty("errors", errors);
		}
		return problem;
	}

}
