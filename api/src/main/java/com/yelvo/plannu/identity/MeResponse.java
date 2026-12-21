package com.yelvo.plannu.identity;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

/**
 * Who is calling and in which workspace.
 */
@Schema(description = "The signed-in user and the workspace the request works in")
public record MeResponse(
		@Schema(description = "User id in Plannu (not the Keycloak subject)") UUID userId,
		String email,
		String name,
		WorkspaceSummary workspace) {

	@Schema(description = "Workspace of the request, with the caller's role in it")
	public record WorkspaceSummary(UUID id, String name, WorkspaceRole role) {
	}

}
