package com.yelvo.plannu.billing.internal.rules;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Optional;
import tools.jackson.databind.JsonNode;

/**
 * What the app reads of an Asaas webhook event (https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook):
 * { id, event, payment | subscription }. Delivered at least once, so the id is the idempotency key.
 *
 * @param subscriptionId the Asaas subscription the event is about; null for a one-off charge
 * @param customerId the Asaas customer of the charge; null when absent
 * @param paymentCents the charge value in cents; null when absent
 * @param dueDate the due date of the charge; null when absent or unreadable
 * @param externalReference the reference we gave Asaas when creating the subscription (the user id); null when absent
 */
public record AsaasEvent(String id, String type, String subscriptionId, String customerId, Long paymentCents, LocalDate dueDate,
		String externalReference) {

	public AsaasEvent(String id, String type, String subscriptionId, String customerId, Long paymentCents, LocalDate dueDate) {
		this(id, type, subscriptionId, customerId, paymentCents, dueDate, null);
	}

	/** Reads a body; empty when it is not an Asaas event (no id or no event name). */
	public static Optional<AsaasEvent> parse(JsonNode body) {
		if (body == null || !body.isObject()) {
			return Optional.empty();
		}
		String id = text(body.get("id"));
		String type = text(body.get("event"));
		if (id == null || type == null) {
			return Optional.empty();
		}
		JsonNode payment = body.path("payment");
		String subscription = text(payment.get("subscription"));
		if (subscription == null) {
			subscription = text(body.path("subscription").get("id"));
		}
		JsonNode value = payment.get("value");
		Long cents = value != null && value.isNumber() ? Math.round(value.asDouble() * 100) : null;
		String reference = text(payment.get("externalReference"));
		if (reference == null) {
			reference = text(body.path("subscription").get("externalReference"));
		}
		return Optional.of(new AsaasEvent(id, type, subscription, text(payment.get("customer")), cents, date(text(payment.get("dueDate"))),
			reference));
	}

	private static String text(JsonNode node) {
		return node != null && node.isString() && !node.asString().isBlank() ? node.asString() : null;
	}

	private static LocalDate date(String value) {
		try {
			return value == null ? null : LocalDate.parse(value);
		}
		catch (DateTimeParseException e) {
			return null;
		}
	}

}
