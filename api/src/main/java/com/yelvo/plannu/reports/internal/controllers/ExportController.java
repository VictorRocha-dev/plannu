package com.yelvo.plannu.reports.internal.controllers;

import com.yelvo.plannu.reports.internal.services.ExportService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import java.time.LocalDate;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Downloads. They write straight to the response while the database is read, so nothing is held in memory.
 */
@RestController
@RequestMapping("/export")
@Tag(name = "Export")
class ExportController {

	private final ExportService exports;
	private final Clock clock;

	ExportController(ExportService exports, Clock clock) {
		this.exports = exports;
		this.clock = clock;
	}

	@GetMapping("/transactions")
	@Operation(summary = "Exportar lançamentos: every transaction as CSV",
		description = "Excel-friendly: UTF-8 with BOM, semicolon separator, comma decimals, CRLF lines, oldest first.")
	@ApiResponse(responseCode = "200", description = "plannu-lancamentos.csv",
		content = @Content(mediaType = "text/csv", schema = @Schema(type = "string")))
	void transactions(HttpServletResponse response) throws IOException {
		download(response, "text/csv;charset=UTF-8", "plannu-lancamentos.csv");
		exports.writeTransactionsCsv(response.getOutputStream());
	}

	@GetMapping("/data")
	@Operation(summary = "Exportar meus dados: a ZIP with every table of the workspace and its attachments",
		description = "dados/{table}.json (snake_case columns, money in cents, expenses negative), "
			+ "anexos/{transaction id}/{attachment id}-{name} and LEIA-ME.txt.")
	@ApiResponse(responseCode = "200", description = "plannu-meus-dados-YYYY-MM-DD.zip",
		content = @Content(mediaType = "application/zip", schema = @Schema(type = "string", format = "binary")))
	void data(HttpServletResponse response) throws IOException {
		download(response, "application/zip", "plannu-meus-dados-" + LocalDate.now(clock) + ".zip");
		exports.writeDataArchive(response.getOutputStream());
	}

	private static void download(HttpServletResponse response, String type, String fileName) {
		response.setContentType(type);
		response.setHeader(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName + "\"");
		response.setHeader(HttpHeaders.CACHE_CONTROL, "private, no-store");
		response.setHeader("X-Content-Type-Options", "nosniff");
	}

}
