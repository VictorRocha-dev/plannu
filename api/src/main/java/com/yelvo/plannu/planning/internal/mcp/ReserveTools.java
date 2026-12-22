package com.yelvo.plannu.planning.internal.mcp;

import com.yelvo.plannu.mcp.McpTools;
import com.yelvo.plannu.mcp.ToolInputException;
import com.yelvo.plannu.planning.internal.dto.MoveKind;
import com.yelvo.plannu.planning.internal.dto.MoveRequest;
import com.yelvo.plannu.planning.internal.dto.MoveResponse;
import com.yelvo.plannu.planning.internal.dto.NewReserveAccountRequest;
import com.yelvo.plannu.planning.internal.dto.ReserveRequest;
import com.yelvo.plannu.planning.internal.dto.YieldRequest;
import com.yelvo.plannu.planning.internal.services.ReserveService;
import com.yelvo.plannu.planning.WithdrawReason;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Component;

/**
 * The emergency reserve for the assistant. Thin: the rules live in {@link ReserveService}, shared with REST.
 */
@Component
class ReserveTools {

	private static final String BAD_RANGE = "Dados inválidos. Confira os campos e tente de novo.";

	/** The reserve with, when asked, its latest movements and the balance at the end of recent months. */
	record Detailed(Object reserve, Object movements, Object history) {
	}

	private final McpTools tools;
	private final ReserveService reserve;

	ReserveTools(McpTools tools, ReserveService reserve) {
		this.tools = tools;
		this.reserve = reserve;
	}

	@McpTool(name = "reserve_get", title = "Get the emergency reserve",
		description = "The reserve plan (target, monthly deposit or target month, yield), the accounts that count toward it with "
			+ "their balances, how much is saved and the estimated yield not posted yet. movements (1 to 500) adds the latest "
			+ "money in and out; historyMonths (1 to 120) adds what was saved at the end of each recent month. Answers 404 when "
			+ "there is no reserve yet.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult get(
			@McpToolParam(required = false, description = "How many latest movements to include, 1 to 500.") Integer movements,
			@McpToolParam(required = false, description = "How many months of history to include, 1 to 120.") Integer historyMonths) {
		return tools.read(() -> {
			if ((movements != null && (movements < 1 || movements > 500)) || (historyMonths != null && (historyMonths < 1 || historyMonths > 120))) {
				throw ToolInputException.of(movements != null && (movements < 1 || movements > 500) ? "movements" : "historyMonths", BAD_RANGE);
			}
			return new Detailed(reserve.get(), movements == null ? null : reserve.movements(movements),
				historyMonths == null ? null : reserve.history(historyMonths));
		});
	}

	@McpTool(name = "reserve_save", title = "Create the reserve or change its plan",
		description = "Creates the reserve or REPLACES its plan with the given one (send every field: targetCents, extraCents, "
			+ "accountIds, yieldKind CDI/SAVINGS/FIXED/NONE, cdiShare as a fraction where 1 is 100% of the CDI, cdiRate, fixedRate "
			+ "as fractions a year, planMode MONTHLY or DATE, monthlyCents, targetMonth YYYY-MM for DATE, milestones in cents or "
			+ "empty). Linking other accounts restarts the yield estimate from today. With newAccount, also opens an account of "
			+ "its own out of the overall balance with what is already saved there (balanceCents) and links it. Call reserve_get "
			+ "first to keep what is not changing.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult save(
			@McpToolParam(description = "The whole plan.") ReserveRequest plan,
			@McpToolParam(required = false, description = "A new account for the reserve, created together with the plan. Not idempotent: each call opens another account.") NewReserveAccountRequest newAccount) {
		return tools.write(() -> {
			ReserveRequest valid = tools.valid(plan);
			return newAccount == null ? reserve.save(valid) : reserve.saveWithAccount(valid, tools.valid(newAccount));
		});
	}

	@McpTool(name = "reserve_delete", title = "Delete the reserve",
		description = "Deletes the reserve plan. The accounts and every transaction stay exactly as they were. Ask the person "
			+ "before calling.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = true, idempotentHint = true, openWorldHint = false))
	CallToolResult delete() {
		return tools.write(() -> {
			reserve.delete();
			return null;
		});
	}

	@McpTool(name = "reserve_move", title = "Put money in the reserve or take it out",
		description = "Posts ONE move on a reserve account: DEPOSIT or WITHDRAWAL of a positive amountCents, up to today. With "
			+ "otherAccountId it is a transfer with that account; without it, an income (deposit) or an expense (withdrawal) from "
			+ "outside the app's accounts. A withdrawal cannot pass the balance of the account. reason (withdrawals) is one of "
			+ "the app's reasons. Not idempotent: each call posts another move. Returns the id of the transaction.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false))
	CallToolResult move(
			@McpToolParam(description = "DEPOSIT or WITHDRAWAL.") MoveKind kind,
			@McpToolParam(description = "Positive amount in cents.") Long amountCents,
			@McpToolParam(description = "A reserve account.") UUID accountId,
			@McpToolParam(required = false, description = "The account on the other side; leave out for money from or to outside the app.") UUID otherAccountId,
			@McpToolParam(description = "Date, YYYY-MM-DD, up to today.") LocalDate date,
			@McpToolParam(required = false, description = "Withdrawals only: why it was taken out.") WithdrawReason reason,
			@McpToolParam(required = false, description = "Free notes.") String notes) {
		return tools.write(() -> new MoveResponse(reserve.move(tools.valid(new MoveRequest(kind, amountCents, accountId, otherAccountId, date, reason, notes)))));
	}

	@McpTool(name = "reserve_post_yield", title = "Post the yield of a reserve account",
		description = "Adds the yield to a reserve account as a balance adjustment dated yesterday (the balance grows, the income of "
			+ "the month does not). Not idempotent: each call posts another adjustment; take amountCents from the pending yield in "
			+ "reserve_get.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false))
	CallToolResult postYield(
			@McpToolParam(description = "The reserve account.") UUID accountId,
			@McpToolParam(description = "Yield in cents.") Long amountCents) {
		return tools.write(() -> {
			reserve.postYield(tools.valid(new YieldRequest(accountId, amountCents)));
			return null;
		});
	}

}
