package com.yelvo.plannu.reports.internal.controllers;

import com.yelvo.plannu.reports.internal.dto.CategoryTotalResponse;
import com.yelvo.plannu.reports.internal.dto.MonthTotalsResponse;
import com.yelvo.plannu.reports.internal.dto.PendingBillResponse;
import com.yelvo.plannu.reports.internal.dto.ReportBasis;
import com.yelvo.plannu.reports.internal.dto.ReportKind;
import com.yelvo.plannu.reports.internal.dto.ReportRowResponse;
import com.yelvo.plannu.reports.internal.services.OverviewService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The reads behind the widgets of the home (Receita e Despesa mensal, Maiores gastos, A pagar, A receber).
 */
@RestController
@RequestMapping("/reports/overview")
@Tag(name = "Overview")
@ApiResponse(responseCode = "400", description = "Invalid parameter; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class OverviewReportController {

	private final OverviewService overview;

	OverviewReportController(OverviewService overview) {
		this.overview = overview;
	}

	@GetMapping("/month-totals")
	@Operation(summary = "Receita mensal and Despesa mensal")
	MonthTotalsResponse monthTotals(
			@RequestParam(required = false) @Parameter(description = "YYYY-MM; the current month when omitted", example = "2026-12") YearMonth month) {
		return overview.monthTotals(month);
	}

	@GetMapping("/category-totals")
	@Operation(summary = "Totals by category in a period (\"Maiores gastos\")",
		description = "One kind; card items count on the date the basis says. Biggest sum first (expenses are "
			+ "negative). Subcategories are not rolled into their parent: that is the client's choice.")
	List<CategoryTotalResponse> categoryTotals(
			@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
			@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
			@RequestParam(defaultValue = "EXPENSE") ReportKind kind,
			@RequestParam(defaultValue = "PURCHASE") ReportBasis basis,
			@RequestParam(required = false) List<UUID> accountIds,
			@RequestParam(required = false) List<UUID> cardIds,
			@RequestParam(required = false) List<UUID> tagIds) {
		return overview.categoryTotals(start, end, kind, basis, orEmpty(accountIds), orEmpty(cardIds), orEmpty(tagIds));
	}

	@GetMapping("/category-expenses")
	@Operation(summary = "The month's expenses in some categories (the sheet behind a \"Maiores gastos\" slice)",
		description = "Card purchases by purchase date; newest first. uncategorized adds the ones with no category.")
	List<ReportRowResponse> categoryExpenses(
			@RequestParam(required = false) @Parameter(description = "YYYY-MM; the current month when omitted", example = "2026-12") YearMonth month,
			@RequestParam(required = false) List<UUID> categoryIds,
			@RequestParam(defaultValue = "false") boolean uncategorized) {
		return overview.categoryExpenses(month, orEmpty(categoryIds), uncategorized);
	}

	@GetMapping("/pending")
	@Operation(summary = "A pagar (EXPENSE) and A receber (INCOME)",
		description = "Unpaid account items and, for expenses, card invoices still owing: everything overdue plus what is "
			+ "due in the next three months. Oldest first.")
	List<PendingBillResponse> pending(@RequestParam(defaultValue = "EXPENSE") ReportKind kind) {
		return overview.pending(kind);
	}

	private static <T> List<T> orEmpty(List<T> values) {
		return values == null ? List.of() : values;
	}

}
