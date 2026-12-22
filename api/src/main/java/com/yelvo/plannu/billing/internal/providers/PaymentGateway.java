package com.yelvo.plannu.billing.internal.providers;

import com.yelvo.plannu.billing.PaymentMethod;
import java.time.LocalDate;
import java.util.List;

/**
 * What the app asks of the payment provider (Asaas). The only thing that reaches the provider's network; tests replace it.
 * Money is always in cents here and in the app; the adapter converts to the reais Asaas reads.
 */
public interface PaymentGateway {

	/** The customer whose externalReference is the user id, or a new one. */
	Customer findOrCreateCustomer(CustomerInput input);

	/**
	 * Creates the subscription with the billing type the person chose. For a card the card is validated by Asaas at once, and
	 * the first charge is made when {@code nextDueDate} is today.
	 */
	GatewaySubscription createSubscription(SubscriptionInput input);

	/** Changes what the next charges are: value, cycle, billing type. Charges already generated stay as they are. */
	GatewaySubscription updateSubscription(String id, SubscriptionChange change);

	/** Swaps the card of a subscription for the next charges. The card passes through memory only. */
	CardOnFile updateCreditCard(String id, CardInput card, HolderInput holder, String remoteIp);

	/** The Pix QR code of a charge. */
	PixCode pixQrCode(String paymentId);

	/** The digitable line of a boleto charge. */
	String boletoLine(String paymentId);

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
	 * @param method PIX, BOLETO or CREDIT_CARD
	 * @param cycle MONTHLY or YEARLY
	 * @param nextDueDate the first charge
	 * @param card only for CREDIT_CARD
	 * @param holder only for CREDIT_CARD
	 * @param remoteIp the buyer's IP address (never the server's), only for CREDIT_CARD
	 */
	record SubscriptionInput(String customerId, PaymentMethod method, long valueCents, String cycle, LocalDate nextDueDate,
			String description, String externalReference, CardInput card, HolderInput holder, String remoteIp) {

		@Override
		public String toString() {
			return "SubscriptionInput[" + method + ", " + cycle + ", card " + (card == null ? "none" : "***") + "]";
		}

	}

	/**
	 * The live subscriptions of the account in Asaas (found by the reference we gave when creating them), so a creation whose
	 * answer was lost can be found again instead of repeated.
	 */
	List<ExistingSubscription> findSubscriptions(String externalReference);

	/** A subscription as the listing shows it. */
	record ExistingSubscription(String id, String cycle, long valueCents, String billingType) {
	}

	/** What changes for the next charges; a null field stays as it is. */
	record SubscriptionChange(Long valueCents, String cycle, PaymentMethod method) {
	}

	/**
	 * A card as typed. It exists only in memory, only on the way to Asaas: nothing prints it, whatever the call.
	 */
	record CardInput(String holderName, String number, String expiryMonth, String expiryYear, String cvv) {

		@Override
		public String toString() {
			return "CardInput[***]";
		}

	}

	/** The holder data Asaas requires with a card. Personal data: never printed. */
	record HolderInput(String name, String email, String cpfCnpj, String postalCode, String addressNumber, String phone) {

		@Override
		public String toString() {
			return "HolderInput[***]";
		}

	}

	/** What Asaas says about the card it holds: the brand and the last four digits, nothing more. */
	record CardOnFile(String brand, String last4) {
	}

	/**
	 * @param encodedImage the QR code as a base64 PNG
	 * @param payload the "copy and paste" text
	 * @param expiresAt when the code stops working, as Asaas gives it; may be null
	 */
	record PixCode(String encodedImage, String payload, java.time.Instant expiresAt) {
	}

	/**
	 * @param cycle MONTHLY or YEARLY
	 * @param status ACTIVE, EXPIRED or INACTIVE
	 * @param card brand and last four digits when Asaas answered with them (a card subscription); else null
	 */
	record GatewaySubscription(String id, String cycle, String status, boolean deleted, CardOnFile card) {
	}

	/**
	 * @param status the Asaas status (PENDING, RECEIVED, CONFIRMED, OVERDUE, REFUNDED...)
	 * @param method the Asaas billing type (UNDEFINED, PIX, BOLETO, CREDIT_CARD...)
	 * @param paidOn the day the customer paid, when known
	 * @param invoiceUrl the Asaas invoice, where the customer pays it or sees it
	 * @param bankSlipUrl the boleto PDF, for a boleto charge
	 */
	record Payment(String id, LocalDate dueDate, LocalDate paidOn, long cents, String status, String method,
			String description, String invoiceUrl, String receiptUrl, boolean deleted, String bankSlipUrl) {
	}

}
