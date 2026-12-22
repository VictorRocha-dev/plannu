package com.yelvo.plannu.investments.internal.controllers;

import com.yelvo.plannu.investments.internal.dto.ImportPlan;
import com.yelvo.plannu.investments.internal.dto.ImportResult;
import com.yelvo.plannu.investments.internal.dto.UndoResult;
import com.yelvo.plannu.investments.internal.rules.ParsedFile;
import com.yelvo.plannu.investments.internal.services.B3ImportService;
import com.yelvo.plannu.shared.web.ProblemException;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Import of investments from the files of the B3. The body is read by hand, up to a cap, and rebuilt by
 * {@code B3Wire}: nothing in the files is trusted. The sheets (xlsx, csv) are read in the browser, which sends their rows.
 */
@RestController
@RequestMapping("/investments/imports")
@Tag(name = "Investment imports")
@ApiResponse(responseCode = "400", description = "Invalid files or business rule; the text says which",
	content = @Content(mediaType = "application/problem+json"))
@ApiResponse(responseCode = "413", description = "The body is above 16 MB",
	content = @Content(mediaType = "application/problem+json"))
class B3ImportController {

	/**
	 * The rows arrive as JSON objects (about 300 bytes each with realistic text, 500 with the longest names), not in the web's
	 * compact format: the 20,000 rows B3Wire allows come to 6 to 10 MB. The limit sits above that, so it is the row limit that
	 * stops a person, and it only refuses a body that is clearly more than any valid one, before it is parsed.
	 */
	static final int MAX_BYTES = 16 * 1024 * 1024;
	private static final String TOO_LARGE = "Os arquivos passam de 16 MB. Baixe um período menor.";
	private static final String INTERRUPTED = "O envio foi interrompido. Tente de novo.";
	private static final String INVALID_FILES = "Arquivo inválido. Envie de novo.";

	private final B3ImportService imports;
	private final ObjectMapper json;

	B3ImportController(B3ImportService imports, ObjectMapper json) {
		this.imports = imports;
		this.json = json;
	}

	private static final String BODY_DOC = "JSON body: `accountId` (an account that holds investments), `files` (up to 10, "
		+ "each with `name`, `layout` MOVEMENT, TRADE, POSITION or CSV, `rows`, `positions` and `skipped`; up to 20,000 "
		+ "rows in all) and, on commit, `selected` (keys of the rows to import). Read by hand up to 16 MB.";

	@PostMapping(path = "/b3/preview", consumes = MediaType.APPLICATION_JSON_VALUE)
	@Operation(summary = "Preview what B3 files propose for an account", description = "Saves nothing. " + BODY_DOC,
		requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(content = @Content(
			mediaType = "application/json", schema = @Schema(type = "object"))))
	ImportPlan preview(HttpServletRequest request) throws IOException {
		JsonNode body = read(request);
		// Before the transaction of the preview: the provider may be slow.
		imports.warmMarketList();
		return imports.preview(files(body), accountId(body));
	}

	@PostMapping(path = "/b3", consumes = MediaType.APPLICATION_JSON_VALUE)
	@Operation(summary = "Import the chosen rows of B3 files as one batch",
		description = "All or nothing: a row that does not add up stops everything. " + BODY_DOC,
		requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(content = @Content(
			mediaType = "application/json", schema = @Schema(type = "object"))))
	@ApiResponse(responseCode = "201", description = "Created; the batch can be undone")
	ResponseEntity<ImportResult> commit(HttpServletRequest request) throws IOException {
		JsonNode body = read(request);
		List<String> selected = new ArrayList<>();
		JsonNode chosen = body.path("selected");
		if (!chosen.isArray()) {
			throw ProblemException.invalid("selected", "Seleção inválida.");
		}
		for (JsonNode key : chosen) {
			if (!key.isString()) {
				throw ProblemException.invalid("selected", "Seleção inválida.");
			}
			selected.add(key.asString());
		}
		imports.warmMarketList();
		ImportResult result = imports.commit(files(body), accountId(body), selected);
		return ResponseEntity.created(URI.create("/investments/imports/" + result.batchId())).body(result);
	}

	@DeleteMapping("/{batchId}")
	@Operation(summary = "Undo an import of investments",
		description = "Removes its moves, their transactions and the investments left with nothing. Refused while something "
			+ "registered later depends on them.")
	@ApiResponse(responseCode = "404", description = "No such import in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "Something registered later depends on the import",
		content = @Content(mediaType = "application/problem+json"))
	UndoResult undo(@PathVariable UUID batchId) {
		return imports.undo(batchId);
	}

	private List<ParsedFile> files(JsonNode body) {
		return imports.decode(body.get("files"));
	}

	private static UUID accountId(JsonNode body) {
		JsonNode id = body.path("accountId");
		try {
			return id.isString() ? UUID.fromString(id.asString()) : null;
		}
		catch (IllegalArgumentException e) {
			return null;
		}
	}

	/** The body, capped before it is parsed. */
	private JsonNode read(HttpServletRequest request) throws IOException {
		long declared = request.getContentLengthLong();
		if (declared > MAX_BYTES) {
			throw ProblemException.tooLarge(TOO_LARGE);
		}
		byte[] content = request.getInputStream().readNBytes(MAX_BYTES + 1);
		if (content.length > MAX_BYTES) {
			throw ProblemException.tooLarge(TOO_LARGE);
		}
		if (declared >= 0 && declared != content.length) {
			throw ProblemException.invalid(INTERRUPTED);
		}
		try {
			JsonNode body = json.readTree(content);
			if (body == null || !body.isObject()) {
				throw ProblemException.invalid(ValidationMessages.INVALID_INPUT);
			}
			return body;
		}
		catch (JacksonException e) {
			throw ProblemException.invalid(INVALID_FILES);
		}
	}

}
