package com.yelvo.plannu.billing.internal.controllers;

import com.yelvo.plannu.billing.internal.dto.BillingResponse;
import com.yelvo.plannu.billing.internal.dto.CheckoutResponse;
import com.yelvo.plannu.billing.internal.dto.PaymentHistoryResponse;
import com.yelvo.plannu.billing.internal.dto.SubscribeRequest;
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

	BillingController(SubscriptionService subscriptions, CheckoutService checkout, CurrentUser currentUser) {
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
	@Operation(summary = "Subscribe to a plan",
		description = "Answers the Asaas invoice URL, where the person picks Pix, boleto or card. The CPF is needed only the "
			+ "first time and is never stored. Works even when the access is read only.")
	@ApiResponse(responseCode = "400", description = "Invalid CPF or a plan that is not offered; field errors under \"errors\"",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "Already active, or billing is off on this server",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "503", description = "Payments unavailable (no Asaas key) or Asaas did not answer",
		content = @Content(mediaType = "application/problem+json"))
	CheckoutResponse subscribe(@Valid @RequestBody SubscribeRequest request) {
		return checkout.subscribe(currentUser.require(), request.plan(), request.cpf());
	}

	@PostMapping("/cancel")
	@Operation(summary = "Cancel the subscription",
		description = "No new charges. The paid period (or the trial) stays usable until its end.")
	@ApiResponse(responseCode = "409", description = "There is nothing to cancel, or billing is off on this server",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "503", description = "Asaas did not answer",
		content = @Content(mediaType = "application/problem+json"))
	BillingResponse cancel() {
		return checkout.cancel(currentUser.require());
	}

	@GetMapping("/payments")
	@Operation(summary = "Payment history", description = "The charges in Asaas, newest first.")
	PaymentHistoryResponse payments() {
		return checkout.history(currentUser.require());
	}

}
