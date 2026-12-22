package com.yelvo.plannu.billing.internal;

import java.util.HashMap;
import java.util.Map;

/**
 * The bodies of POST /billing/subscribe the payment screen would send.
 */
public final class PaymentBodies {

	public static final String CPF = "529.982.247-25";
	/** The card Asaas publishes for the sandbox (approved). */
	public static final String CARD_NUMBER = "4444444444444444";

	private PaymentBodies() {
	}

	public static Map<String, Object> holder() {
		return new HashMap<>(Map.of("name", "Maria Teste", "cpf", CPF, "phone", "11987654321", "postalCode", "01310-100", "addressNumber", "150"));
	}

	public static Map<String, Object> pix() {
		return body("MONTHLY", "PIX", null);
	}

	public static Map<String, Object> boleto() {
		return body("MONTHLY", "BOLETO", null);
	}

	public static Map<String, Object> card(String number) {
		return body("MONTHLY", "CREDIT_CARD", new HashMap<>(Map.of("holderName", "MARIA TESTE", "number", number, "expiryMonth", "12",
			"expiryYear", String.valueOf(java.time.Year.now().getValue() + 2), "cvv", "123")));
	}

	public static Map<String, Object> body(String plan, String method, Map<String, Object> card) {
		Map<String, Object> body = new HashMap<>();
		body.put("plan", plan);
		body.put("method", method);
		body.put("holder", holder());
		if (card != null) {
			body.put("card", card);
		}
		return body;
	}

}
