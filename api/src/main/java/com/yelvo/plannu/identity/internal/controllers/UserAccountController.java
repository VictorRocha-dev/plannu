package com.yelvo.plannu.identity.internal.controllers;

import com.yelvo.plannu.identity.MeResponse;
import com.yelvo.plannu.identity.internal.dto.AcceptTermsRequest;
import com.yelvo.plannu.identity.internal.dto.RenameRequest;
import com.yelvo.plannu.identity.internal.services.UserAccountService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The signed-in person: who they are, their name, the terms they accepted and the deletion of the account.
 */
@RestController
@RequestMapping("/me")
@Tag(name = "Identity")
class UserAccountController {

	private final UserAccountService account;

	UserAccountController(UserAccountService account) {
		this.account = account;
	}

	@GetMapping
	@Operation(summary = "Current user, workspace, terms and account state",
		description = "Creates the user and a personal workspace on the first call. Works while the account is waiting to be deleted.")
	@ApiResponse(responseCode = "400", description = "X-Workspace-Id is not a UUID",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "403", description = "The user is not a member of the workspace in X-Workspace-Id",
		content = @Content(mediaType = "application/problem+json"))
	MeResponse me() {
		return account.me();
	}

	@PatchMapping
	@Operation(summary = "Change the name",
		description = "Spaces are collapsed; up to 80 characters. Allowed even when the subscription is read only.")
	@ApiResponse(responseCode = "400", description = "Empty or too long name; field errors under \"errors\"",
		content = @Content(mediaType = "application/problem+json"))
	MeResponse rename(@Valid @RequestBody RenameRequest request, @AuthenticationPrincipal Jwt token) {
		return account.rename(request.name(), token.getClaimAsString("azp"));
	}

	@PostMapping("/terms")
	@Operation(summary = "Accept the Termos de uso and the Política de privacidade",
		description = "Records the version and the time. Only the version in force can be accepted; accepting it again changes nothing. "
			+ "Allowed even when the subscription is read only.")
	@ApiResponse(responseCode = "409", description = "The terms changed since the person read them: read GET /me again",
		content = @Content(mediaType = "application/problem+json"))
	MeResponse acceptTerms(@Valid @RequestBody AcceptTermsRequest request) {
		return account.acceptTerms(request.version());
	}

	@DeleteMapping
	@Operation(summary = "Delete the account in 7 days",
		description = "Cancels the Asaas subscription at once and closes the account: until the date every request but GET /me, "
			+ "the data export and POST /me/restore answers 403 with the code account_deletion_scheduled and the date. On the date "
			+ "a job deletes the data, the files and the login. Allowed even when the subscription is read only.")
	@ApiResponse(responseCode = "403", description = "The account cannot be deleted (code account_protected) or is already scheduled "
		+ "(code account_deletion_scheduled)", content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "503", description = "Asaas did not answer, or deletion is not configured on this server: nothing was scheduled",
		content = @Content(mediaType = "application/problem+json"))
	MeResponse delete(@AuthenticationPrincipal Jwt token) {
		return account.requestDeletion(token.getClaimAsString("azp"));
	}

	@PostMapping("/restore")
	@Operation(summary = "Take the deletion back",
		description = "Brings the account back as it was. A paid period that is still running stays valid; the subscription was "
			+ "canceled and is not renewed by itself: subscribe again to keep it going. Does nothing when no deletion is scheduled.")
	@ApiResponse(responseCode = "409", description = "The server already began deleting the account (code account_deleting)",
		content = @Content(mediaType = "application/problem+json"))
	MeResponse restore() {
		return account.restore();
	}

}
