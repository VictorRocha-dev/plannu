package com.yelvo.plannu.billing.internal.dto;

import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.Plan;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

/**
 * What the payment screen sends to subscribe. Holds personal data and, for a card, the card itself: it only lives for the
 * request, goes to Asaas and is gone; toString prints nothing of it, so it cannot reach a log by accident.
 */
public record SubscribeRequest(
		@Schema(description = "A plan listed in GET /billing; one that is not offered answers 400") @NotNull(message = "Escolha o plano.") Plan plan,
		@Schema(description = "PIX, BOLETO or CREDIT_CARD") @NotNull(message = "Escolha como pagar.") PaymentMethod method,
		@Schema(description = "Who pays") @NotNull(message = "Informe os dados de quem paga.") Holder holder,
		@Schema(nullable = true, description = "Only for CREDIT_CARD") Card card) {

	@Override
	public String toString() {
		return "SubscribeRequest[" + plan + ", " + method + "]";
	}

	@Schema(name = "PayerInput", description = "The person who pays. The CPF goes to Asaas and is never stored. A card also needs phone, postalCode "
		+ "and addressNumber (Asaas asks for them).")
	public record Holder(@Schema(description = "Full name") String name,
			@Schema(description = "CPF, with or without punctuation") String cpf,
			@Schema(nullable = true, description = "Digits with the area code; required for a card") String phone,
			@Schema(nullable = true, description = "CEP; required for a card") String postalCode,
			@Schema(nullable = true, description = "Number of the address; required for a card") String addressNumber) {

		@Override
		public String toString() {
			return "Holder[***]";
		}

	}

	@Schema(name = "CardInput", description = "The card as typed. Only passes through to Asaas: it is never stored nor logged.")
	public record Card(String holderName, String number, String expiryMonth, String expiryYear, String cvv) {

		@Override
		public String toString() {
			return "Card[***]";
		}

	}

}
