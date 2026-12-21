package com.yelvo.plannu.reports.internal.controllers;

import com.yelvo.plannu.reports.internal.dto.CategoryReportResponse;
import com.yelvo.plannu.reports.internal.dto.CategorySeriesResponse;
import com.yelvo.plannu.reports.internal.dto.CommitmentsResponse;
import com.yelvo.plannu.reports.internal.dto.ComparisonReportResponse;
import com.yelvo.plannu.reports.internal.dto.FlowRowResponse;
import com.yelvo.plannu.reports.internal.dto.Granularity;
import com.yelvo.plannu.reports.internal.dto.ReportBasis;
import com.yelvo.plannu.reports.internal.dto.TagReportResponse;
import com.yelvo.plannu.reports.internal.services.BreakdownService;
import com.yelvo.plannu.reports.internal.services.CashFlowService;
import com.yelvo.plannu.reports.internal.services.CommitmentService;
import com.yelvo.plannu.reports.internal.services.ComparisonService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The tabs of Relatórios. Read-only; every month defaults to the current one, every money value is cents.
 */
@RestController
@RequestMapping("/reports")
@Tag(name = "Reports")
@ApiResponse(responseCode = "400", description = "Invalid parameter; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class ReportController {

	private static final String MONTH = "YYYY-MM; the current month when omitted";

	private final BreakdownService breakdowns;
	private final CashFlowService cashFlow;
	private final CommitmentService commitments;
	private final ComparisonService comparisons;

	ReportController(BreakdownService breakdowns, CashFlowService cashFlow, CommitmentService commitments,
			ComparisonService comparisons) {
		this.breakdowns = breakdowns;
		this.cashFlow = cashFlow;
		this.commitments = commitments;
		this.comparisons = comparisons;
	}

	@GetMapping("/categories")
	@Operation(summary = "Categorias: expenses and incomes of a month by category",
		description = "Main categories biggest first, subcategories inside (the main category's own items last), each "
			+ "with the transactions behind it. Unpaid items count; transfers, adjustments and invoice payments do not.")
	CategoryReportResponse categories(
			@RequestParam(required = false) @Parameter(description = MONTH, example = "2026-12") YearMonth month,
			@RequestParam(defaultValue = "PURCHASE") ReportBasis basis,
			@RequestParam(required = false) @Parameter(description = "Exact categories: a main category stands for its own items only") List<UUID> categoryIds,
			@RequestParam(required = false) @Parameter(description = "Accounts; with cardIds, an item of either counts") List<UUID> accountIds,
			@RequestParam(required = false) List<UUID> cardIds,
			@RequestParam(required = false) @Parameter(description = "true: only paid; false: only pending; omitted: both") Boolean paid) {
		return breakdowns.categories(month, basis, orEmpty(categoryIds), orEmpty(accountIds), orEmpty(cardIds), paid);
	}

	@GetMapping("/categories/series")
	@Operation(summary = "Categorias, as lines: each category's total in each period",
		description = "The same groups and order as /reports/categories, with one value per period. The period can be "
			+ "DAILY, WEEKLY or MONTHLY (the 12 months ending in month); CUMULATIVE is for the cash flow only.")
	CategorySeriesResponse series(
			@RequestParam(required = false) @Parameter(description = MONTH, example = "2026-12") YearMonth month,
			@RequestParam(defaultValue = "DAILY") Granularity period,
			@RequestParam(defaultValue = "PURCHASE") ReportBasis basis,
			@RequestParam(required = false) List<UUID> categoryIds,
			@RequestParam(required = false) List<UUID> accountIds,
			@RequestParam(required = false) List<UUID> cardIds,
			@RequestParam(required = false) Boolean paid) {
		return breakdowns.series(month, period, basis, orEmpty(categoryIds), orEmpty(accountIds), orEmpty(cardIds), paid);
	}

	@GetMapping("/tags")
	@Operation(summary = "Tags: expenses and incomes of a month by tag",
		description = "A transaction with two tags counts in both; untagged ones are left out (see sharedTags).")
	TagReportResponse tags(
			@RequestParam(required = false) @Parameter(description = MONTH, example = "2026-12") YearMonth month,
			@RequestParam(defaultValue = "PURCHASE") ReportBasis basis) {
		return breakdowns.tags(month, basis);
	}

	@GetMapping("/cash-flow")
	@Operation(summary = "Fluxo de caixa: money in, money out, result and balance per period",
		description = "Over all accounts, or over one (accountId, whose transfers are money in or out). Card purchases "
			+ "count when their invoice is paid. includeUnpaid adds pending items on their date and open invoices on "
			+ "their due date.")
	@ApiResponse(responseCode = "404", description = "No such account in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	List<FlowRowResponse> cashFlow(
			@RequestParam(required = false) @Parameter(description = MONTH, example = "2026-12") YearMonth month,
			@RequestParam(defaultValue = "WEEKLY") Granularity period,
			@RequestParam(required = false) UUID accountId,
			@RequestParam(defaultValue = "false") boolean includeUnpaid) {
		return cashFlow.flow(month, period, accountId, includeUnpaid);
	}

	@GetMapping("/commitments")
	@Operation(summary = "Compromissos: installments and fixed expenses already entered, 12 months from the month",
		description = "Card items count in the month of their invoice, account items on their date. The months sum "
			+ "everything; the plans and fixed expenses list only what is not settled yet.")
	CommitmentsResponse commitments(
			@RequestParam(required = false) @Parameter(description = MONTH, example = "2026-12") YearMonth month) {
		return commitments.commitments(month);
	}

	@GetMapping("/comparison")
	@Operation(summary = "Comparar meses: the categories of a month against another month or the recent average",
		description = "Compares second with first (any month, before or after) or with the mean of the six months "
			+ "before it (first = average). While one of the months is the current one, both stop at today's day "
			+ "(day) unless wholeMonth.")
	ComparisonReportResponse comparison(
			@RequestParam @Parameter(description = "YYYY-MM, or \"average\"", example = "2026-11") String first,
			@RequestParam @Parameter(description = "YYYY-MM, different from first", example = "2026-12") YearMonth second,
			@RequestParam(defaultValue = "PURCHASE") ReportBasis basis,
			@RequestParam(defaultValue = "false") boolean wholeMonth) {
		return comparisons.compare(first, second, basis, wholeMonth);
	}

	private static <T> List<T> orEmpty(List<T> values) {
		return values == null ? List.of() : values;
	}

}
