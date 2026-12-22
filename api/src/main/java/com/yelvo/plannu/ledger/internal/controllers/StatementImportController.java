package com.yelvo.plannu.ledger.internal.controllers;

import com.yelvo.plannu.ledger.internal.dto.CsvMappingRequest;
import com.yelvo.plannu.ledger.internal.dto.StatementBatchResponse;
import com.yelvo.plannu.ledger.internal.dto.StatementCommitRequest;
import com.yelvo.plannu.ledger.internal.dto.StatementCommitResponse;
import com.yelvo.plannu.ledger.internal.dto.StatementPreviewResponse;
import com.yelvo.plannu.ledger.internal.dto.UndoStatementResponse;
import com.yelvo.plannu.ledger.internal.rules.StatementCsv;
import com.yelvo.plannu.ledger.internal.rules.Statements;
import com.yelvo.plannu.ledger.internal.services.StatementImportService;
import com.yelvo.plannu.shared.web.ProblemException;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.io.IOException;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/imports/statements")
@Tag(name = "Statement imports")
@ApiResponse(responseCode = "400", description = "Invalid file, body or business rule; the text says which",
	content = @Content(mediaType = "application/problem+json"))
class StatementImportController {

	private static final int MAX_MAPPING = 2000;

	private final StatementImportService imports;
	private final ObjectMapper json;

	StatementImportController(StatementImportService imports, ObjectMapper json) {
		this.imports = imports;
		this.json = json;
	}

	@PostMapping(path = "/preview", consumes = MediaType.APPLICATION_OCTET_STREAM_VALUE)
	@Operation(summary = "Read an OFX or CSV statement and compare it with what the app has",
		description = "The file is the raw request body (no multipart), up to 5 MB and 5,000 rows, recognized by its "
			+ "content. Exactly one of `accountId` and `cardId`. A CSV also needs `mapping` (JSON, URL-encoded) with the "
			+ "columns. Saves nothing.",
		requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(content = @Content(
			mediaType = "application/octet-stream", schema = @Schema(type = "string", format = "binary"))))
	@ApiResponse(responseCode = "413", description = "Content-Length is above 5 MB",
		content = @Content(mediaType = "application/problem+json"))
	StatementPreviewResponse preview(HttpServletRequest request, @RequestParam(required = false) UUID accountId,
			@RequestParam(required = false) UUID cardId,
			@RequestParam(required = false) @Parameter(description = "CSV columns, as JSON") String mapping,
			@RequestHeader(name = "X-File-Name", required = false)
			@Parameter(description = "URL-encoded name of the file") String fileName) throws IOException {
		long declared = request.getContentLengthLong();
		if (declared > Statements.MAX_BYTES) {
			throw ProblemException.tooLarge("O arquivo passa de 5 MB. Exporte um período menor.");
		}
		// One byte past the limit is enough to know it is too large without reading the rest.
		byte[] content = request.getInputStream().readNBytes(Statements.MAX_BYTES + 1);
		if (content.length > Statements.MAX_BYTES) {
			throw ProblemException.tooLarge("O arquivo passa de 5 MB. Exporte um período menor.");
		}
		if (declared >= 0 && declared != content.length) {
			throw ProblemException.invalid("O envio foi interrompido. Tente de novo.");
		}
		return imports.preview(new StatementImportService.Target(accountId, cardId), decode(fileName), content, mapping(mapping));
	}

	@GetMapping("/csv-preset")
	@Operation(summary = "The CSV columns used the last time for an account or card",
		description = "Answers 204 when there are none, or when they are no longer valid.")
	@ApiResponse(responseCode = "204", description = "None kept")
	ResponseEntity<CsvMappingRequest> preset(@RequestParam(required = false) UUID accountId, @RequestParam(required = false) UUID cardId) {
		return imports.csvPreset(new StatementImportService.Target(accountId, cardId)).map(ResponseEntity::ok)
			.orElseGet(() -> ResponseEntity.noContent().build());
	}

	@PostMapping
	@Operation(summary = "Import the rows kept from a statement as one batch",
		description = "All or nothing. Rows dated up to today are paid. Card rows go to the bill of `invoiceMonth`, or "
			+ "of their own date when it is null.")
	@ApiResponse(responseCode = "201", description = "Created; the batch can be undone")
	ResponseEntity<StatementCommitResponse> commit(@Valid @RequestBody StatementCommitRequest request) {
		StatementCommitResponse created = imports.commit(request);
		return ResponseEntity.created(URI.create("/imports/statements")).body(created);
	}

	@GetMapping
	@Operation(summary = "List the statement imports", description = "Newest first, with what is left of each.")
	List<StatementBatchResponse> list(@RequestParam(defaultValue = "50") @Parameter(description = "1 to 200") int limit) {
		if (limit < 1 || limit > 200) {
			throw ProblemException.invalid("limit", ValidationMessages.INVALID_INPUT);
		}
		return imports.list(limit);
	}

	@DeleteMapping("/{id}")
	@Operation(summary = "Undo a statement import",
		description = "Removes its transactions and the batch. Refused when one of them was linked to an investment since.")
	@ApiResponse(responseCode = "404", description = "No such import in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "A transaction was linked to an investment",
		content = @Content(mediaType = "application/problem+json"))
	UndoStatementResponse undo(@PathVariable UUID id) {
		return new UndoStatementResponse(imports.undo(id));
	}

	private StatementCsv.Mapping mapping(String text) {
		if (text == null || text.isBlank()) {
			return null;
		}
		if (text.length() > MAX_MAPPING) {
			throw ProblemException.invalid("mapping", ValidationMessages.INVALID_INPUT);
		}
		try {
			return json.readValue(text, CsvMappingRequest.class).toMapping();
		}
		catch (JacksonException e) {
			throw ProblemException.invalid("mapping", "Escolha as colunas do arquivo.");
		}
	}

	private static String decode(String name) {
		if (name == null) {
			return "";
		}
		try {
			return URLDecoder.decode(name.replace("+", "%2B"), StandardCharsets.UTF_8);
		}
		catch (IllegalArgumentException e) {
			return "";
		}
	}

}
