package com.yelvo.plannu.ledger.internal.controllers;

import com.yelvo.plannu.ledger.internal.dto.CardSummaryResponse;
import com.yelvo.plannu.ledger.internal.dto.InvoicePaymentRequest;
import com.yelvo.plannu.ledger.internal.dto.InvoiceResponse;
import com.yelvo.plannu.ledger.internal.dto.TransactionResponse;
import com.yelvo.plannu.ledger.internal.services.InvoiceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/cards")
@Tag(name = "Card invoices")
@ApiResponse(responseCode = "404", description = "No such card in the workspace",
	content = @Content(mediaType = "application/problem+json"))
class InvoiceController {

	private final InvoiceService invoices;

	InvoiceController(InvoiceService invoices) {
		this.invoices = invoices;
	}

	@GetMapping("/summaries")
	@Operation(summary = "Current invoice and available limit of every active card")
	List<CardSummaryResponse> summaries() {
		return invoices.summaries();
	}

	@GetMapping("/invoices")
	@Operation(summary = "The invoices of one month for every card",
		description = "One call for all cards (the agenda needs them together); same shape as the invoices of one card. "
			+ "Archived cards are included: their bills are still due. A card with no items due that month has no entry.")
	List<InvoiceResponse> invoicesOfMonth(
			@RequestParam @Parameter(description = "The month the invoices are due, YYYY-MM", example = "2027-01") YearMonth month) {
		return invoices.invoicesOfMonth(month);
	}

	@GetMapping("/{id}/invoices")
	@Operation(summary = "Invoices of a card",
		description = "One per month that has items, oldest first, with closing and due dates and status.")
	List<InvoiceResponse> invoices(@PathVariable UUID id) {
		return invoices.invoices(id);
	}

	@GetMapping("/{id}/invoices/{month}/transactions")
	@Operation(summary = "Items of an invoice", description = "Purchases newest first, bill payments last.")
	List<TransactionResponse> items(@PathVariable UUID id,
			@PathVariable @Parameter(description = "The month the invoice is due, YYYY-MM", example = "2027-01") YearMonth month) {
		return invoices.items(id, month);
	}

	@PostMapping("/{id}/invoices/{month}/payments")
	@Operation(summary = "Pay (part of) an invoice from an account")
	@ApiResponse(responseCode = "201", description = "Created; Location points at the payment")
	@ApiResponse(responseCode = "400", description = "Invalid body or no such account",
		content = @Content(mediaType = "application/problem+json"))
	ResponseEntity<TransactionResponse> pay(@PathVariable UUID id,
			@PathVariable @Parameter(description = "The month the invoice is due, YYYY-MM", example = "2027-01") YearMonth month,
			@Valid @RequestBody InvoicePaymentRequest request) {
		TransactionResponse payment = invoices.pay(id, month, request);
		return ResponseEntity.created(URI.create("/transactions/" + payment.id())).body(payment);
	}

}
