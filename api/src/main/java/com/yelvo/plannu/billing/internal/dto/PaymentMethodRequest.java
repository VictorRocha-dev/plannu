package com.yelvo.plannu.billing.internal.dto;

import com.yelvo.plannu.billing.PaymentMethod;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

/**
 * Change how the account pays (from the next charge on), or swap the card. For a card, holder and card are required.
 */
public record PaymentMethodRequest(
		@NotNull(message = "Escolha como pagar.") PaymentMethod method,
		@Schema(nullable = true, description = "Required for CREDIT_CARD") SubscribeRequest.Holder holder,
		@Schema(nullable = true, description = "Required for CREDIT_CARD") SubscribeRequest.Card card) {

	@Override
	public String toString() {
		return "PaymentMethodRequest[" + method + "]";
	}

}
