package com.yelvo.plannu.billing.internal.providers;

import java.time.LocalDate;
import java.util.List;

/**
 * What the app asks of the payment provider (Asaas). The only thing that reaches the provider's network; tests replace it.
 * Money is always in cents here and in the app; the adapter converts to the reais Asaas reads.
 */
public interface PaymentGateway {

	/** The customer whose externalReference is the user id, or a new one. */
	Customer findOrCreateCustomer(CustomerInput input);

	/** billingType UNDEFINED: the customer picks Pix, boleto or card on the Asaas invoice page. */
	GatewaySubscription createSubscription(SubscriptionInput input);

	GatewaySubscription getSubscription(String id);

	/** Removes the subscription; Asaas also removes its pending charges. */
	void cancelSubscription(String id);

	List<Payment> listSubscriptionPayments(String subscriptionId);

	/** The customer's charges, as Asaas lists them (one page). */
	List<Payment> listCustomerPayments(String customerId, int limit);

	/**
	 * @param cpfCnpj digits only; sent to Asaas, never stored nor logged by the app
	 * @param externalReference the id of the user, so the customer can be found again
	 */
	record CustomerInput(String name, String email, String cpfCnpj, String externalReference) {
	}

	record Customer(String id, boolean deleted) {
	}

	/**
	 * @param cycle MONTHLY or YEARLY
	 * @param nextDueDate the first charge
	 * @param successUrl where the payment page sends the person after paying; null for none
	 */
	record SubscriptionInput(String customerId, long valueCents, String cycle, LocalDate nextDueDate, String description,
			String externalReference, String successUrl) {
	}

	/**
	 * @param cycle MONTHLY or YEARLY
	 * @param status ACTIVE, EXPIRED or INACTIVE
	 */
	record GatewaySubscription(String id, String cycle, String status, boolean deleted) {
	}

	/**
	 * @param status the Asaas status (PENDING, RECEIVED, CONFIRMED, OVERDUE, REFUNDED...)
	 * @param method the Asaas billing type (UNDEFINED, PIX, BOLETO, CREDIT_CARD...)
	 * @param paidOn the day the customer paid, when known
	 * @param invoiceUrl the Asaas invoice, where the customer pays it or sees it
	 */
	record Payment(String id, LocalDate dueDate, LocalDate paidOn, long cents, String status, String method,
			String description, String invoiceUrl, String receiptUrl, boolean deleted) {
	}

}
