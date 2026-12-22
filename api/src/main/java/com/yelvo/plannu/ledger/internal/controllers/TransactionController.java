package com.yelvo.plannu.ledger.internal.controllers;

import com.yelvo.plannu.ledger.internal.dto.AdjustmentRequest;
import com.yelvo.plannu.ledger.internal.dto.AdjustmentResponse;
import com.yelvo.plannu.ledger.internal.dto.BulkRequest;
import com.yelvo.plannu.ledger.internal.dto.BulkResponse;
import com.yelvo.plannu.ledger.internal.dto.CreateTransactionRequest;
import com.yelvo.plannu.ledger.internal.dto.DailyBalanceResponse;
import com.yelvo.plannu.ledger.internal.dto.DeletedResponse;
import com.yelvo.plannu.ledger.internal.dto.EntryKind;
import com.yelvo.plannu.ledger.internal.dto.InvoicePaymentRequest;
import com.yelvo.plannu.ledger.internal.dto.PaidRequest;
import com.yelvo.plannu.ledger.internal.dto.Scope;
import com.yelvo.plannu.ledger.internal.dto.TransactionDetailsResponse;
import com.yelvo.plannu.ledger.internal.dto.TransactionFilter;
import com.yelvo.plannu.ledger.internal.dto.TransactionListResponse;
import com.yelvo.plannu.ledger.internal.dto.TransactionPatchRequest;
import com.yelvo.plannu.ledger.internal.dto.TransactionResponse;
import com.yelvo.plannu.ledger.internal.dto.TransactionStatsResponse;
import com.yelvo.plannu.ledger.internal.services.BalanceService;
import com.yelvo.plannu.ledger.internal.services.BudgetTransactionService;
import com.yelvo.plannu.ledger.internal.services.DailyBalanceService;
import com.yelvo.plannu.ledger.internal.services.TransactionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import com.yelvo.plannu.shared.web.ProblemException;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/transactions")
@Tag(name = "Transactions")
@ApiResponse(responseCode = "400", description = "Invalid body or business rule; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class TransactionController {

	private static final int MAX_IDS = 200;

	private final TransactionService transactions;
	private final BalanceService balances;
	private final BudgetTransactionService budgetTransactions;
	private final DailyBalanceService dailyBalances;

	TransactionController(TransactionService transactions, BalanceService balances,
			BudgetTransactionService budgetTransactions, DailyBalanceService dailyBalances) {
		this.transactions = transactions;
		this.balances = balances;
		this.budgetTransactions = budgetTransactions;
		this.dailyBalances = dailyBalances;
	}

	@GetMapping
	@Operation(summary = "List transactions of a period, or read some by id",
		description = "Newest first, with the totals bar. Bill payments are left out unless the list is filtered by "
			+ "accounts alone (a bank statement). Text search ignores case and matches description and notes. "
			+ "Filtering by a category includes its subcategories. With `ids` (at most 200) the period and the filters are "
			+ "ignored: it answers those transactions in full, in one call, and an id that is not in the workspace is simply absent.")
	@ApiResponse(responseCode = "400", description = "Neither `start` and `end` nor `ids`, or more than 200 ids",
		content = @Content(mediaType = "application/problem+json"))
	TransactionListResponse list(
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
			@RequestParam(required = false) @Parameter(description = "Transactions to read by id, instead of a period; at most 200") List<UUID> ids,
			@RequestParam(required = false) @Parameter(description = "Accounts (source or destination of a transfer)") List<UUID> accountIds,
			@RequestParam(required = false) @Parameter(description = "Cards (their items, not their bill payments)") List<UUID> cardIds,
			@RequestParam(required = false) List<EntryKind> kinds,
			@RequestParam(required = false) List<UUID> categoryIds,
			@RequestParam(required = false) List<UUID> tagIds,
			@RequestParam(required = false) String search) {
		if (ids != null && !ids.isEmpty()) {
			if (ids.size() > MAX_IDS) {
				throw ProblemException.invalid("ids", "Informe até " + MAX_IDS + " lançamentos por vez.");
			}
			return transactions.listByIds(ids);
		}
		if (start == null || end == null) {
			throw ProblemException.invalid(start == null ? "start" : "end", "Informe o período.");
		}
		return transactions.list(new TransactionFilter(start, end, orEmpty(accountIds), orEmpty(cardIds), orEmpty(kinds),
			orEmpty(categoryIds), orEmpty(tagIds), search));
	}

	@GetMapping("/budget-place")
	@Operation(summary = "Transactions behind one place of the budget in a month",
		description = "Newest first. The place is \"free\", \"none\" (expenses in no part) or the id of a part; a part "
			+ "for saving also lists what went into the reserve. Empty without a budget.")
	@ApiResponse(responseCode = "404", description = "No such budget part in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	List<TransactionResponse> budgetPlace(
			@RequestParam @Parameter(description = "YYYY-MM", example = "2026-12") String month,
			@RequestParam String place) {
		return budgetTransactions.list(month, place);
	}

	@GetMapping("/stats")
	@Operation(summary = "How many transactions there are and the oldest date",
		description = "Every transaction of the workspace, bill payments and adjustments included; the date is null when there are none.")
	TransactionStatsResponse stats() {
		return transactions.stats();
	}

	@GetMapping("/daily-balances")
	@Operation(summary = "Balance at the end of each day of a period",
		description = "The same rule as the Saldo Geral: active accounts included in the total, paid rows only. "
			+ "Card purchases count when their invoice is paid. At most one year.")
	List<DailyBalanceResponse> dailyBalances(
			@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
			@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end) {
		return dailyBalances.balances(start, end);
	}

	@GetMapping("/{id}")
	@Operation(summary = "Get a transaction with its place in its series")
	@ApiResponse(responseCode = "404", description = "No such transaction in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	TransactionDetailsResponse get(@PathVariable UUID id) {
		return transactions.details(id);
	}

	@PostMapping
	@Operation(summary = "Create a transaction",
		description = "Also writes its installments (repeat INSTALLMENT) or about five years of occurrences "
			+ "(repeat FIXED). Answers every row created, in order.")
	@ApiResponse(responseCode = "201", description = "Created; Location points at the first row")
	ResponseEntity<List<TransactionResponse>> create(@Valid @RequestBody CreateTransactionRequest request) {
		List<TransactionResponse> created = transactions.create(request);
		return ResponseEntity.created(URI.create("/transactions/" + created.get(0).id())).body(created);
	}

	@PatchMapping("/{id}")
	@Operation(summary = "Edit a transaction",
		description = "scope ONE changes the row alone, FUTURE it and the next ones of its series, ALL the whole "
			+ "series. Date, paid and invoice change the chosen row only. Answers every row changed.")
	@ApiResponse(responseCode = "404", description = "No such transaction in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "A bill payment cannot change origin here",
		content = @Content(mediaType = "application/problem+json"))
	List<TransactionResponse> update(@PathVariable UUID id, @Valid @RequestBody TransactionPatchRequest patch,
			@RequestParam(defaultValue = "ONE") Scope scope) {
		return transactions.update(id, patch, scope);
	}

	@DeleteMapping("/{id}")
	@Operation(summary = "Delete a transaction",
		description = "scope as in the edit. Takes its attachments with it. Answers how many rows were deleted.")
	@ApiResponse(responseCode = "404", description = "No such transaction in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	DeletedResponse delete(@PathVariable UUID id, @RequestParam(defaultValue = "ONE") Scope scope) {
		return transactions.delete(id, scope);
	}

	@PatchMapping("/{id}/paid")
	@Operation(summary = "Mark an account transaction as paid or unpaid")
	@ApiResponse(responseCode = "404", description = "No such transaction in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "Card items are paid through their invoice",
		content = @Content(mediaType = "application/problem+json"))
	TransactionResponse setPaid(@PathVariable UUID id, @Valid @RequestBody PaidRequest request) {
		return transactions.setPaid(id, request.paid());
	}

	@PostMapping("/{id}/duplicates")
	@Operation(summary = "Duplicate a transaction",
		description = "A copy of one occurrence (same date, value, invoice and tags) outside any series.")
	@ApiResponse(responseCode = "201", description = "Created; Location points at the copy")
	@ApiResponse(responseCode = "404", description = "No such transaction in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "Bill payments cannot be duplicated",
		content = @Content(mediaType = "application/problem+json"))
	ResponseEntity<TransactionResponse> duplicate(@PathVariable UUID id) {
		TransactionResponse copy = transactions.duplicate(id);
		return ResponseEntity.created(URI.create("/transactions/" + copy.id())).body(copy);
	}

	@PutMapping("/{id}/invoice-payment")
	@Operation(summary = "Edit a card invoice payment",
		description = "Account, amount and date. The payment stays on its card and invoice.")
	@ApiResponse(responseCode = "404", description = "No such invoice payment in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	TransactionResponse updateInvoicePayment(@PathVariable UUID id, @Valid @RequestBody InvoicePaymentRequest request) {
		return transactions.updateInvoicePayment(id, request);
	}

	@PostMapping("/bulk")
	@Operation(summary = "Act on many transactions at once",
		description = "Mark paid or unpaid (account rows only; card items are skipped), delete, or set the category "
			+ "(expenses and incomes only) or the place in the budget (expenses only). Unknown ids are ignored, except for "
			+ "DELETE (404).")
	BulkResponse bulk(@Valid @RequestBody BulkRequest request) {
		return transactions.bulk(request);
	}

	@PostMapping("/adjustments")
	@Operation(summary = "Adjust an account's balance",
		description = "Posts the difference between the informed balance and the current one as a paid adjustment. "
			+ "Nothing is posted when they already match.")
	AdjustmentResponse adjust(@Valid @RequestBody AdjustmentRequest request) {
		return balances.adjust(request);
	}

	private static <T> List<T> orEmpty(List<T> list) {
		return list == null ? List.of() : list;
	}

}
