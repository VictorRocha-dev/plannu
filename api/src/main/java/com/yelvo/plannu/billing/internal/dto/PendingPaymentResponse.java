package com.yelvo.plannu.billing.internal.dto;

import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.Plan;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.time.LocalDate;

@Schema(description = "The charge the person has to pay now (or is being analysed). Reloading the page returns the same one, "
	+ "so the Pix code or the boleto is never created twice.")
public record PendingPaymentResponse(String id, PaymentMethod method, Plan plan, long cents, LocalDate dueDate, Status status,
		@Schema(nullable = true) Pix pix, @Schema(nullable = true) Boleto boleto) {

	@Schema(name = "PendingPaymentStatus")
	public enum Status {
		/** Waiting for the person to pay. */
		WAITING,
		/** A card charge that Asaas has not decided yet. */
		IN_ANALYSIS,
		/** Past its due date and still unpaid. */
		OVERDUE
	}

	public record Pix(@Schema(description = "The QR code as a base64 PNG (no data: prefix)") String qrCodePng,
			@Schema(description = "The copy and paste text") String copyPaste,
			@Schema(nullable = true, description = "When the code stops working, as Asaas gives it (a year for a charge with a due "
				+ "date). Once it passes, GET /billing asks Asaas for a new code") Instant expiresAt) {
	}

	public record Boleto(@Schema(description = "The digitable line") String digitableLine,
			@Schema(nullable = true, description = "The PDF of the boleto") String pdfUrl) {
	}

}
