package com.yelvo.plannu.identity;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Identity")
class MeController {

	private final CurrentUser currentUser;
	private final CurrentWorkspace currentWorkspace;

	MeController(CurrentUser currentUser, CurrentWorkspace currentWorkspace) {
		this.currentUser = currentUser;
		this.currentWorkspace = currentWorkspace;
	}

	@GetMapping("/me")
	@Operation(summary = "Current user and workspace",
		description = "Creates the user and a personal workspace on the first call.")
	@Parameter(name = "X-Workspace-Id", in = ParameterIn.HEADER, required = false,
		description = "Workspace to work in. Defaults to the personal workspace.")
	@ApiResponse(responseCode = "400", description = "X-Workspace-Id is not a UUID",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "403", description = "The user is not a member of the workspace in X-Workspace-Id",
		content = @Content(mediaType = "application/problem+json"))
	MeResponse me() {
		UserRef user = currentUser.require();
		WorkspaceRef workspace = currentWorkspace.require();
		return new MeResponse(user.id(), user.email(), user.name(),
			new MeResponse.WorkspaceSummary(workspace.id(), workspace.name(), workspace.role()));
	}

}
