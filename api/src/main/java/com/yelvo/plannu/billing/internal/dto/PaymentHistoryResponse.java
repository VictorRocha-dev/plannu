package com.yelvo.plannu.billing.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;

@Schema(description = "The charges of the account in Asaas, newest first. available false when Asaas cannot be asked now.")
public record PaymentHistoryResponse(boolean available, List<Entry> payments) {

	public record Entry(String id, LocalDate dueDate, @Schema(nullable = true) LocalDate paidOn, long cents,
			@Schema(description = "The Asaas status: PENDING, RECEIVED, CONFIRMED, OVERDUE, REFUNDED...") String status,
			@Schema(description = "The Asaas billing type: UNDEFINED, PIX, BOLETO, CREDIT_CARD...") String method,
			@Schema(nullable = true) String description,
			@Schema(nullable = true, description = "The Asaas invoice: pay it, or see it") String invoiceUrl,
			@Schema(nullable = true) String receiptUrl) {
	}

}
