package com.yelvo.plannu.ledger.internal.controllers;

import com.yelvo.plannu.ledger.internal.dto.AttachmentResponse;
import com.yelvo.plannu.ledger.internal.rules.Attachments;
import com.yelvo.plannu.ledger.internal.services.AttachmentService;
import com.yelvo.plannu.shared.web.ProblemException;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.List;
import java.util.UUID;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Attachments")
class AttachmentController {

	private final AttachmentService attachments;

	AttachmentController(AttachmentService attachments) {
		this.attachments = attachments;
	}

	@GetMapping("/transactions/{id}/attachments")
	@Operation(summary = "List the files of a transaction", description = "Metadata only, oldest first.")
	@ApiResponse(responseCode = "404", description = "No such transaction in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	List<AttachmentResponse> list(@PathVariable UUID id) {
		return attachments.list(id);
	}

	@PostMapping(path = "/transactions/{id}/attachments", consumes = MediaType.APPLICATION_OCTET_STREAM_VALUE)
	@Operation(summary = "Add one file to a transaction",
		description = "The file is the raw request body (no multipart), up to 10 MB; at most 10 files per "
			+ "transaction. Accepts PNG, JPEG, WEBP, HEIC and PDF, recognized by their content: the declared type "
			+ "is ignored. The name is a label only: the server cleans it and stores the file under its own key.",
		requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(content = @Content(
			mediaType = "application/octet-stream", schema = @Schema(type = "string", format = "binary"))))
	@ApiResponse(responseCode = "201", description = "Created; Location points at the file")
	@ApiResponse(responseCode = "400", description = "Empty, too large, not an accepted type, or over the limit of files",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "404", description = "No such transaction in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "413", description = "Content-Length is above 10 MB",
		content = @Content(mediaType = "application/problem+json"))
	ResponseEntity<AttachmentResponse> add(@PathVariable UUID id, HttpServletRequest request,
			@RequestHeader(name = "X-File-Name", required = false)
			@Parameter(description = "URL-encoded name of the file, used as its label") String fileName) throws IOException {
		long declared = request.getContentLengthLong();
		if (declared > Attachments.MAX_BYTES) {
			throw ProblemException.tooLarge(Attachments.ERROR_SIZE);
		}
		// One byte past the limit is enough to know it is too large without reading the rest.
		byte[] content = request.getInputStream().readNBytes(Attachments.MAX_BYTES + 1);
		if (declared >= 0 && declared != content.length) {
			throw ProblemException.invalid("O envio foi interrompido. Tente de novo.");
		}
		AttachmentResponse created = attachments.add(id, decode(fileName), content);
		return ResponseEntity.created(URI.create("/attachments/" + created.id())).body(created);
	}

	@DeleteMapping("/transactions/{id}/attachments")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "Remove files of a transaction", description = "Ids of another transaction are ignored.")
	@ApiResponse(responseCode = "404", description = "No such transaction in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	void delete(@PathVariable UUID id,
			@RequestParam @Parameter(description = "Attachment ids, at most 100") List<UUID> ids) {
		if (ids.size() > Attachments.MAX_PER_TRANSACTION * 10) {
			throw ProblemException.invalid("ids", ValidationMessages.INVALID_INPUT);
		}
		attachments.delete(id, ids);
	}

	@GetMapping("/attachments/{id}")
	@Operation(summary = "Download a file", description = "Shown inline; `download=1` makes the browser save it.")
	@ApiResponse(responseCode = "200", description = "The file",
		content = @Content(mediaType = "*/*", schema = @Schema(type = "string", format = "binary")))
	@ApiResponse(responseCode = "404", description = "No such attachment in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	ResponseEntity<InputStreamResource> file(@PathVariable UUID id, @RequestParam(required = false) String download) {
		AttachmentService.StoredStream file = attachments.open(id);
		String name = file.name();
		String ascii = Normalizer.normalize(name, Normalizer.Form.NFD).replaceAll("[^\\x20-\\x7e]", "")
			.replaceAll("[\"\\\\]", "");
		String disposition = download != null ? "attachment" : "inline";
		return ResponseEntity.ok()
			.header(HttpHeaders.CONTENT_TYPE, file.mime())
			.header(HttpHeaders.CONTENT_LENGTH, String.valueOf(file.size()))
			.header(HttpHeaders.CONTENT_DISPOSITION,
				disposition + "; filename=\"" + ascii + "\"; filename*=UTF-8''" + encodeName(name))
			.header("X-Content-Type-Options", "nosniff")
			// Inline files open in the API's own origin: sandbox and no sub-resources keep a crafted PDF or image inert.
			.header("Content-Security-Policy", "sandbox; default-src 'none'")
			.header(HttpHeaders.CACHE_CONTROL, "private, no-cache")
			.body(new InputStreamResource(file.content()));
	}

	/** A malformed escape leaves the file with the default name. */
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

	/** RFC 5987 value: everything outside the safe set is percent-encoded. */
	static String encodeName(String name) {
		String encoded = URLEncoder.encode(name, StandardCharsets.UTF_8).replace("+", "%20");
		StringBuilder out = new StringBuilder();
		for (char c : encoded.toCharArray()) {
			out.append(c == '\'' || c == '(' || c == ')' || c == '*' ? String.format("%%%02X", (int) c) : String.valueOf(c));
		}
		// URLEncoder leaves * . - _ alone; encodeURIComponent leaves ! ~ ' ( ) * . - _ alone: the replacement above
		// already encodes ' ( ) *, and ~ and ! are escaped by URLEncoder where JavaScript keeps them.
		return out.toString().replace("%7E", "~").replace("%21", "!");
	}

}
