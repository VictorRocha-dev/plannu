package com.yelvo.plannu.billing.internal.controllers;

import com.yelvo.plannu.billing.internal.dto.BillingResponse;
import com.yelvo.plannu.billing.internal.dto.CancelRequest;
import com.yelvo.plannu.billing.internal.dto.PaymentHistoryResponse;
import com.yelvo.plannu.billing.internal.dto.PaymentMethodRequest;
import com.yelvo.plannu.billing.internal.dto.PlanRequest;
import com.yelvo.plannu.billing.internal.dto.SubscribeRequest;
import com.yelvo.plannu.shared.security.ClientAddress;
import jakarta.servlet.http.HttpServletRequest;
import com.yelvo.plannu.billing.internal.services.CheckoutService;
import com.yelvo.plannu.billing.internal.services.SubscriptionService;
import com.yelvo.plannu.identity.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The subscription of the signed-in account. It always belongs to the account's personal workspace, whatever X-Workspace-Id says.
 */
@RestController
@RequestMapping("/billing")
@Tag(name = "Billing")
class BillingController {

	private final SubscriptionService subscriptions;
	private final CheckoutService checkout;
	private final CurrentUser currentUser;
	private final ClientAddress clientAddress;

	BillingController(SubscriptionService subscriptions, CheckoutService checkout, CurrentUser currentUser, ClientAddress clientAddress) {
		this.clientAddress = clientAddress;
		this.subscriptions = subscriptions;
		this.checkout = checkout;
		this.currentUser = currentUser;
	}

	@GetMapping
	@Operation(summary = "The subscription of the account",
		description = "Status, what it allows now (access), dates, the next charge and the plans on offer. With "
			+ "`enabled` false the server does not charge and nothing is blocked.")
	BillingResponse get() {
		return subscriptions.overview(currentUser.require());
	}

	@PostMapping("/subscribe")
	@Operation(summary = "Subscribe and pay without leaving Plannu",
		description = "Pix, boleto or card, with the data Asaas asks for. Answers the same body as GET /billing: for Pix or boleto "
			+ "`pendingPayment` carries the QR code or the digitable line; a card is approved (status ACTIVE) or in analysis at once. "
			+ "Repeating the request while a charge of the same plan and method is open returns that charge, never a new one. "
			+ "The CPF and the card are never stored.")
	@ApiResponse(responseCode = "400", description = "Invalid data; field errors under \"errors\"",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "code already_subscribed (already paying), or billing is off on this server",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "422", description = "code card_refused, with the reason in Portuguese",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "429", description = "code too_many_attempts: too many card attempts for this account",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "503", description = "Payments unavailable (no Asaas key) or Asaas did not answer",
		content = @Content(mediaType = "application/problem+json"))
	BillingResponse subscribe(@Valid @RequestBody SubscribeRequest request, HttpServletRequest http) {
		return checkout.subscribe(currentUser.require(), request, remoteIp(http));
	}

	@PostMapping("/payment-method")
	@Operation(summary = "Change how the account pays, or swap the card",
		description = "From the next charge on. For CREDIT_CARD, holder and card are required. Same errors as subscribe.")
	@ApiResponse(responseCode = "409", description = "No subscription yet",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "422", description = "code card_refused", content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "429", description = "code too_many_attempts", content = @Content(mediaType = "application/problem+json"))
	BillingResponse paymentMethod(@Valid @RequestBody PaymentMethodRequest request, HttpServletRequest http) {
		return checkout.changePaymentMethod(currentUser.require(), request, remoteIp(http));
	}

	@PostMapping("/plan")
	@Operation(summary = "Change the plan from the next period on",
		description = "The charge already generated keeps its price. `nextPlan` says what starts next.")
	@ApiResponse(responseCode = "409", description = "Not paying yet", content = @Content(mediaType = "application/problem+json"))
	BillingResponse plan(@Valid @RequestBody PlanRequest request) {
		return checkout.changePlan(currentUser.require(), request.plan());
	}

	/** The address of the buyer, which Asaas asks for with a card: forwarded by the web app's server, and only believed from it. */
	private String remoteIp(HttpServletRequest http) {
		return clientAddress.of(http);
	}

	@PostMapping("/cancel")
	@Operation(summary = "Cancel the subscription",
		description = "No new charges. The paid period stays usable until its end, and nothing is deleted. The body is optional: "
			+ "a reason and a comment, kept for the owner of the server.")
	@ApiResponse(responseCode = "400", description = "Unknown reason, or a comment over 500 characters; nothing is canceled",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "There is nothing to cancel, or billing is off on this server",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "503", description = "Asaas did not answer",
		content = @Content(mediaType = "application/problem+json"))
	BillingResponse cancel(@Valid @RequestBody(required = false) CancelRequest feedback) {
		return checkout.cancel(currentUser.require(), feedback == null ? CancelRequest.EMPTY : feedback);
	}

	@GetMapping("/payments")
	@Operation(summary = "Payment history", description = "The charges in Asaas, newest first.")
	PaymentHistoryResponse payments() {
		return checkout.history(currentUser.require());
	}

}
