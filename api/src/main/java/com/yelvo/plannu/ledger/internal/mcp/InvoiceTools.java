package com.yelvo.plannu.ledger.internal.mcp;

import com.yelvo.plannu.ledger.internal.dto.InvoicePaymentRequest;
import com.yelvo.plannu.ledger.internal.dto.InvoiceResponse;
import com.yelvo.plannu.ledger.internal.services.InvoiceService;
import com.yelvo.plannu.mcp.McpTools;
import com.yelvo.plannu.mcp.ToolInputException;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Component;

/**
 * Credit card invoices for the assistant. Thin: the rules live in {@link InvoiceService}, shared with REST.
 */
@Component
class InvoiceTools {

	private final McpTools tools;
	private final InvoiceService invoices;

	InvoiceTools(McpTools tools, InvoiceService invoices) {
		this.tools = tools;
		this.invoices = invoices;
	}

	/** An invoice with the purchases behind it. */
	record Detailed(InvoiceResponse invoice, Object items) {
	}

	@McpTool(name = "invoices_list", title = "Credit card invoices",
		description = "Credit card invoices, named by the month they are due (YYYY-MM). Without arguments: every active card with "
			+ "its current invoice, what is paid and the available limit. With month: the invoices due that month, for all cards. "
			+ "With cardId: every invoice of that card, oldest first, with closing and due dates and status. With cardId and "
			+ "month: that invoice and its items (purchases newest first, payments last). Amounts: purchases are negative.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult list(
			@McpToolParam(required = false, description = "Card (from cards_list).") UUID cardId,
			@McpToolParam(required = false, description = "Invoice month YYYY-MM.") String month) {
		return tools.read(() -> {
			YearMonth parsed = McpTools.month(month);
			if (cardId == null) {
				return parsed == null ? invoices.summaries() : invoices.invoicesOfMonth(parsed);
			}
			if (parsed == null) {
				return invoices.invoices(cardId);
			}
			List<InvoiceResponse> all = invoices.invoices(cardId);
			return new Detailed(all.stream().filter(i -> i.month().equals(parsed.toString())).findFirst().orElse(null),
				invoices.items(cardId, parsed));
		});
	}

	@McpTool(name = "invoices_pay", title = "Pay a credit card invoice",
		description = "Pays all or part of the invoice due in `month` of a card, from an account, on a date: posts one payment "
			+ "(a negative transaction on the account) and returns it. A partial payment carries the rest to the next invoice. "
			+ "Not idempotent: each call posts another payment, so check invoices_list first.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = false, openWorldHint = false))
	CallToolResult pay(
			@McpToolParam(description = "The card.") UUID cardId,
			@McpToolParam(description = "Invoice month YYYY-MM.") String month,
			@McpToolParam(description = "Account the money leaves.") UUID accountId,
			@McpToolParam(description = "Amount paid, positive, in cents.") Long amountCents,
			@McpToolParam(description = "Payment date, YYYY-MM-DD.") LocalDate date) {
		return tools.write(() -> invoices.pay(cardId, requiredMonth(month), tools.valid(new InvoicePaymentRequest(accountId, amountCents, date))));
	}

	private static YearMonth requiredMonth(String month) {
		YearMonth parsed = McpTools.month(month);
		if (parsed == null) {
			throw ToolInputException.of("month", "Informe o mês no formato AAAA-MM.");
		}
		return parsed;
	}

}
