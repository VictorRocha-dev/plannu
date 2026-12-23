package com.yelvo.plannu.planning.internal.mcp;

import com.yelvo.plannu.mcp.McpTools;
import com.yelvo.plannu.planning.internal.dto.BudgetMonthRequest;
import com.yelvo.plannu.planning.internal.dto.BudgetRequest;
import com.yelvo.plannu.planning.internal.services.BudgetService;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import java.util.Map;
import java.util.UUID;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Component;

/**
 * The monthly budget for the assistant. Thin: the rules live in {@link BudgetService}, shared with REST.
 */
@Component
class BudgetTools {

	private final McpTools tools;
	private final BudgetService budget;

	BudgetTools(McpTools tools, BudgetService budget) {
		this.tools = tools;
		this.budget = budget;
	}

	@McpTool(name = "budget_get", title = "Get the budget",
		description = "Without month: the plan, which is the amount the person organizes in a month and its parts in order (each part "
			+ "has a kind: SPENDING or SAVING, and an amount in cents). With month (YYYY-MM): that month planned against spent, per "
			+ "part and in \"free\": usedCents is only what was paid (a card purchase counts when it is made), pendingCents is "
			+ "committed but not paid yet and is NOT in usedCents, leftCents is the limit minus used, and leftAfterPendingCents "
			+ "also takes the pending (negative when it does not fit). availableCents and availableAfterPendingCents are the same "
			+ "for the whole month. Answers 404 when there is no budget yet: "
			+ "create it with budget_save.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult get(@McpToolParam(required = false, description = "Month YYYY-MM. Leave out for the plan.") String month) {
		return tools.read(() -> month == null ? budget.plan() : budget.month(month));
	}

	@McpTool(name = "budget_save", title = "Create the budget or replace its plan",
		description = "Creates the budget, or REPLACES the whole plan: totalCents (what to organize in a month) and parts in order "
			+ "(each: name, icon key such as food/home/car/piggy, color, kind SPENDING or SAVING, amountCents; color is one of 5468dc, e8632c, 2488bd, c2417f, b97d0c, 8457d1, d0445c). Parts with an id "
			+ "are kept and updated; parts without id are created; parts you leave out are DELETED (their expenses stay, in no "
			+ "part). Closed months keep their values; the current and next months follow the new plan. Call budget_get first and "
			+ "send the ids of the parts to keep. Ask the person before dropping parts.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = true, idempotentHint = true, openWorldHint = false))
	CallToolResult save(@McpToolParam(description = "The whole plan.") BudgetRequest plan) {
		return tools.write(() -> budget.save(tools.valid(plan)));
	}

	@McpTool(name = "budget_month_save", title = "Set the budget of one month",
		description = "Sets values for ONE month only: totalCents and amounts (a limit in cents by part id). A part left out of "
			+ "amounts keeps the amount of the plan. Other months are not touched.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult saveMonth(
			@McpToolParam(description = "Month YYYY-MM.") String month,
			@McpToolParam(description = "What to organize in that month, in cents.") Long totalCents,
			@McpToolParam(description = "Limit in cents by part id.") Map<UUID, Long> amounts) {
		return tools.write(() -> budget.saveMonth(month, tools.valid(new BudgetMonthRequest(totalCents, amounts))));
	}

	@McpTool(name = "budget_month_reset", title = "Take a month back to the plan",
		description = "Discards the values set for ONE month (budget_month_save) so it follows the plan again. Nothing else changes. "
			+ "Nothing happens when the month had no values of its own.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = true, idempotentHint = true, openWorldHint = false))
	CallToolResult resetMonth(@McpToolParam(description = "Month YYYY-MM.") String month) {
		return tools.write(() -> {
			budget.resetMonth(month);
			return null;
		});
	}

	@McpTool(name = "budget_delete", title = "Delete the budget",
		description = "Deletes the WHOLE budget: the plan, every part and every month with values of its own. Expenses and the "
			+ "other transactions stay, in no part. Nothing happens without a budget. Ask the person before calling.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = true, idempotentHint = true, openWorldHint = false))
	CallToolResult delete() {
		return tools.write(() -> {
			budget.delete();
			return null;
		});
	}

}
