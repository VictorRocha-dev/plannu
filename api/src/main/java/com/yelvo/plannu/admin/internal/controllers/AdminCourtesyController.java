package com.yelvo.plannu.admin.internal.controllers;

import com.yelvo.plannu.admin.internal.dto.CourtesyGrantRequest;
import com.yelvo.plannu.billing.CourtesyGrant;
import com.yelvo.plannu.billing.CourtesyGrants;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Free access by e-mail: the first writes of the admin module. Same door as the rest of /admin (the realm role in a plannu-web
 * token; the mobile, MCP and demo tokens are 403). Both writes are idempotent and leave one audit line: who, what, never the
 * whole e-mail address.
 */
@RestController
@RequestMapping("/admin/grants")
@Tag(name = "Admin")
@ApiResponse(responseCode = "403", description = "The token does not carry the plannu-admin role, or was not issued to plannu-web",
	content = @Content(mediaType = "application/problem+json"))
class AdminCourtesyController {

	private static final Logger log = LoggerFactory.getLogger(AdminCourtesyController.class);

	private final CourtesyGrants grants;

	AdminCourtesyController(CourtesyGrants grants) {
		this.grants = grants;
	}

	@GetMapping
	@Operation(summary = "The e-mails with free access",
		description = "Newest first, with whether an account already uses each e-mail and whether that account pays.")
	List<CourtesyGrant> list() {
		return grants.list();
	}

	@PostMapping
	@Operation(summary = "Give free access to an e-mail",
		description = "Idempotent: the same e-mail again updates the note and the end date. Takes effect at once, also for an "
			+ "account that already exists. If the person pays (payingToo), the subscription is not canceled: warn on the screen.")
	@ApiResponse(responseCode = "400", description = "Not an e-mail address; field errors under \"errors\"",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "500 grants already",
		content = @Content(mediaType = "application/problem+json"))
	@ResponseStatus(HttpStatus.CREATED)
	CourtesyGrant grant(@Valid @RequestBody CourtesyGrantRequest request, @AuthenticationPrincipal Jwt admin) {
		CourtesyGrant grant = grants.grant(request.email(), request.note(), request.endsOn(), admin.getSubject());
		log.info("Admin {} granted courtesy to {} (ends {})", admin.getSubject(), mask(grant.email()),
			grant.endsOn() == null ? "never" : grant.endsOn());
		return grant;
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "Take the free access back",
		description = "Idempotent (204 even when it is already gone). The person goes back to what they have of their own: no "
			+ "subscription, or the paid one they kept. Takes effect at once.")
	void revoke(@PathVariable UUID id, @AuthenticationPrincipal Jwt admin) {
		boolean removed = grants.revoke(id);
		log.info("Admin {} revoked courtesy grant {} (existed {})", admin.getSubject(), id, removed);
	}

	/** a***@gmail.com: enough to recognise it, not enough to read it. */
	static String mask(String email) {
		int at = email.indexOf('@');
		return at <= 0 ? "***" : email.charAt(0) + "***" + email.substring(at);
	}

}
