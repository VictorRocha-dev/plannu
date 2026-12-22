package com.yelvo.plannu.identity;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

/**
 * Who is calling, in which workspace, which terms they accepted and whether the account is being deleted.
 */
@Schema(description = "The signed-in user, the workspace the request works in, the terms and the state of the account")
public record MeResponse(
		@Schema(description = "User id in Plannu (not the Keycloak subject)") UUID userId,
		String email,
		String name,
		WorkspaceSummary workspace,
		AccountSummary account,
		TermsSummary terms) {

	@Schema(description = "Workspace of the request, with the caller's role in it")
	public record WorkspaceSummary(UUID id, String name, WorkspaceRole role) {
	}

	@Schema(description = "Where the account is in its life. While a deletion is scheduled the API refuses every request "
		+ "except GET /me, the data export and POST /me/restore (403, code account_deletion_scheduled)")
	public record AccountSummary(
			AccountState state,
			@Schema(nullable = true, description = "When the person asked to delete the account") Instant deletionRequestedAt,
			@Schema(nullable = true, description = "When the data is deleted; the account can be restored until then") Instant deletionScheduledFor) {
	}

	@Schema(description = "The Termos de uso and Política de privacidade. Accept again (POST /me/terms) when acceptanceRequired")
	public record TermsSummary(
			@Schema(nullable = true, description = "The version the person accepted; null when none") String acceptedVersion,
			@Schema(nullable = true) Instant acceptedAt,
			@Schema(description = "The version in force") String currentVersion,
			boolean acceptanceRequired) {
	}

}
