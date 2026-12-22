package com.yelvo.plannu.reports.internal.mcp;

import com.yelvo.plannu.mcp.McpTools;
import com.yelvo.plannu.mcp.ToolInputException;
import com.yelvo.plannu.reports.internal.dto.Granularity;
import com.yelvo.plannu.reports.internal.dto.ReportBasis;
import com.yelvo.plannu.reports.internal.dto.ReportKind;
import com.yelvo.plannu.reports.internal.services.BreakdownService;
import com.yelvo.plannu.reports.internal.services.CashFlowService;
import com.yelvo.plannu.reports.internal.services.CommitmentService;
import com.yelvo.plannu.reports.internal.services.ComparisonService;
import com.yelvo.plannu.reports.internal.services.OverviewService;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Component;

/**
 * Reports for the assistant, all read only. Thin: the numbers come from the services behind the report screens.
 */
@Component
class ReportTools {

	private static final String BASIS = "The date card items count on: PURCHASE (default, the day of the purchase), INVOICE (the "
		+ "day the invoice is due) or INSTALLMENT (the date of each installment). Account items always count on their own date.";

	private final McpTools tools;
	private final OverviewService overview;
	private final BreakdownService breakdowns;
	private final CashFlowService cashFlow;
	private final CommitmentService commitments;
	private final ComparisonService comparisons;

	ReportTools(McpTools tools, OverviewService overview, BreakdownService breakdowns, CashFlowService cashFlow,
			CommitmentService commitments, ComparisonService comparisons) {
		this.tools = tools;
		this.overview = overview;
		this.breakdowns = breakdowns;
		this.cashFlow = cashFlow;
		this.commitments = commitments;
		this.comparisons = comparisons;
	}

	@McpTool(name = "reports_month_totals", title = "Income and expenses of a month",
		description = "Income and expenses of a month on a cash basis: incomes and expenses on accounts plus each card invoice due in "
			+ "the month. Transfers and balance adjustments are left out. Expenses are negative.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult monthTotals(@McpToolParam(required = false, description = "Month YYYY-MM. Default: the current month.") String month) {
		return tools.read(() -> overview.monthTotals(McpTools.month(month)));
	}

	@McpTool(name = "reports_category_totals", title = "Totals by category",
		description = "Where the money went (or came from): totals by category in a period, biggest first (expenses are negative). "
			+ "Subcategories are listed on their own, with their own totals. Transfers, adjustments and invoice payments are left "
			+ "out. " + BASIS,
		annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult categoryTotals(
			@McpToolParam(description = "First day, YYYY-MM-DD.") LocalDate start,
			@McpToolParam(description = "Last day, YYYY-MM-DD.") LocalDate end,
			@McpToolParam(required = false, description = "EXPENSE (default) or INCOME.") ReportKind kind,
			@McpToolParam(required = false, description = "PURCHASE (default), INVOICE or INSTALLMENT.") ReportBasis basis,
			@McpToolParam(required = false, description = "Only these accounts.") List<UUID> accountIds,
			@McpToolParam(required = false, description = "Only these cards.") List<UUID> cardIds,
			@McpToolParam(required = false, description = "Only these tags.") List<UUID> tagIds) {
		return tools.read(() -> {
			if (start == null || end == null || end.isBefore(start)) {
				throw ToolInputException.of("end", "Informe o período.");
			}
			return overview.categoryTotals(start, end, kind == null ? ReportKind.EXPENSE : kind, basis == null ? ReportBasis.PURCHASE : basis,
				orEmpty(accountIds), orEmpty(cardIds), orEmpty(tagIds));
		});
	}

	@McpTool(name = "reports_tags", title = "Totals by tag",
		description = "Expenses and incomes of a month by tag. A transaction with two tags counts in both; untagged ones are left "
			+ "out. " + BASIS,
		annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult tags(
			@McpToolParam(required = false, description = "Month YYYY-MM. Default: the current month.") String month,
			@McpToolParam(required = false, description = "PURCHASE (default), INVOICE or INSTALLMENT.") ReportBasis basis) {
		return tools.read(() -> breakdowns.tags(McpTools.month(month), basis == null ? ReportBasis.PURCHASE : basis));
	}

	@McpTool(name = "reports_cash_flow", title = "Cash flow",
		description = "Money in, money out, result and balance per period for a month, over all accounts or one (accountId). period "
			+ "is DAILY, WEEKLY (default), MONTHLY (the 12 months ending in the month) or CUMULATIVE. Card purchases count when "
			+ "their invoice is paid; includeUnpaid also counts pending items on their date and open invoices on their due date.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult cashFlow(
			@McpToolParam(required = false, description = "Month YYYY-MM. Default: the current month.") String month,
			@McpToolParam(required = false, description = "DAILY, WEEKLY, MONTHLY or CUMULATIVE.") Granularity period,
			@McpToolParam(required = false, description = "One account only.") UUID accountId,
			@McpToolParam(required = false, description = "Count pending items too. Default false.") Boolean includeUnpaid) {
		return tools.read(() -> cashFlow.flow(McpTools.month(month), period == null ? Granularity.WEEKLY : period, accountId,
			Boolean.TRUE.equals(includeUnpaid)));
	}

	@McpTool(name = "reports_pending", title = "Bills to pay and to receive",
		description = "What is unpaid: EXPENSE lists bills to pay (unpaid account items and card invoices still owing), INCOME lists "
			+ "what is to receive. Everything overdue plus what is due in the next three months, oldest first.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult pending(@McpToolParam(required = false, description = "EXPENSE (default) or INCOME.") ReportKind kind) {
		return tools.read(() -> overview.pending(kind == null ? ReportKind.EXPENSE : kind));
	}

	@McpTool(name = "reports_commitments", title = "Installments and fixed expenses ahead",
		description = "Installments and fixed (recurring) expenses already entered, for 12 months from the month: what each month "
			+ "already holds, plus the installment plans and fixed expenses not settled yet. Card items count in the month of "
			+ "their invoice, account items on their date.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult commitments(@McpToolParam(required = false, description = "First month YYYY-MM. Default: the current month.") String month) {
		return tools.read(() -> commitments.commitments(McpTools.month(month)));
	}

	@McpTool(name = "reports_compare_months", title = "Compare two months by category",
		description = "Compares the categories of `second` against `first`: another month (YYYY-MM) or the mean of the six months "
			+ "before it (first = \"average\"). While one of the months is the current one, both stop at today's day unless "
			+ "wholeMonth is true. " + BASIS,
		annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult compare(
			@McpToolParam(description = "YYYY-MM, or \"average\".") String first,
			@McpToolParam(description = "YYYY-MM, different from first.") String second,
			@McpToolParam(required = false, description = "PURCHASE (default), INVOICE or INSTALLMENT.") ReportBasis basis,
			@McpToolParam(required = false, description = "Compare whole months even if one is the current one. Default false.") Boolean wholeMonth) {
		return tools.read(() -> {
			if (first == null || second == null) {
				throw ToolInputException.of(first == null ? "first" : "second", "Informe os dois meses.");
			}
			return comparisons.compare(first, McpTools.month(second), basis == null ? ReportBasis.PURCHASE : basis, Boolean.TRUE.equals(wholeMonth));
		});
	}

	private static <T> List<T> orEmpty(List<T> values) {
		return values == null ? List.of() : values;
	}

}
