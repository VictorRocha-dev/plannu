package com.yelvo.plannu.mcp;

import com.yelvo.plannu.billing.WriteGuard;
import com.yelvo.plannu.identity.CurrentWorkspace;
import com.yelvo.plannu.mcp.internal.ToolResults;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.Validator;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.Set;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.ErrorResponseException;

/**
 * What every MCP tool runs through, so a tool stays one thin call to a service. The caller is already authenticated and
 * resolved by the same Spring Security chain and workspace interceptor as REST (the transport runs the tool on the request
 * thread); this class adds what a tool needs on top: the subscription check for writes, input validation with the same
 * Portuguese messages as the API, the error model, and a compact result with the money formatted.
 */
@Component
public class McpTools {

	private static final Logger log = LoggerFactory.getLogger(McpTools.class);

	private final CurrentWorkspace workspace;
	private final WriteGuard writeGuard;
	private final Validator validator;
	private final ToolResults results;

	McpTools(CurrentWorkspace workspace, WriteGuard writeGuard, Validator validator, ToolResults results) {
		this.workspace = workspace;
		this.writeGuard = writeGuard;
		this.validator = validator;
		this.results = results;
	}

	/** Runs a tool that only reads: it works whatever the subscription says. */
	public CallToolResult read(Supplier<?> action) {
		return run(false, action);
	}

	/** Runs a tool that changes data: refused with the 402 of the API when the subscription only allows reading. */
	public CallToolResult write(Supplier<?> action) {
		return run(true, action);
	}

	/**
	 * Checks a request with the bean validation of its record, so the messages are the ones the REST endpoints answer.
	 *
	 * @throws ConstraintViolationException listing every wrong field
	 */
	public <T> T valid(T request) {
		if (request == null) {
			throw ToolInputException.of("request", "Dados inválidos. Confira os campos e tente de novo.");
		}
		Set<ConstraintViolation<T>> violations = validator.validate(request);
		if (!violations.isEmpty()) {
			throw new ConstraintViolationException(violations);
		}
		return request;
	}

	/**
	 * A month typed as YYYY-MM; null stays null (the service picks the current month).
	 *
	 * @throws ToolInputException when it is not a month
	 */
	public static YearMonth month(String text) {
		if (text == null) {
			return null;
		}
		try {
			return YearMonth.parse(text.strip());
		}
		catch (DateTimeParseException e) {
			throw ToolInputException.of("month", "Informe o mês no formato AAAA-MM.");
		}
	}

	private CallToolResult run(boolean write, Supplier<?> action) {
		try {
			if (workspace.find().isEmpty()) {
				return results.failure(401, "Sessão inválida. Conecte o Plannu de novo.");
			}
			if (write) {
				writeGuard.requireFullAccess();
			}
			return results.success(action.get());
		}
		catch (ErrorResponseException e) {
			return results.failure(e);
		}
		catch (ConstraintViolationException e) {
			return results.failure(e);
		}
		catch (ToolInputException e) {
			return results.failure(e);
		}
		catch (RuntimeException e) {
			// Never show internals to the assistant (or to a prompt injection): the log has the cause.
			log.error("MCP tool failed", e);
			return results.failure(500, "Não foi possível concluir. Tente de novo em instantes.");
		}
	}

}
