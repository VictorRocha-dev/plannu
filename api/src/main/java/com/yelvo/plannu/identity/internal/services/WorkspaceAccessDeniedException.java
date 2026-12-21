package com.yelvo.plannu.identity.internal.services;

import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

/**
 * 403 as application/problem+json: the user is not a member of the workspace asked for.
 */
public class WorkspaceAccessDeniedException extends ErrorResponseException {

	public WorkspaceAccessDeniedException(UUID workspaceId) {
		super(HttpStatus.FORBIDDEN, problem(), null);
	}

	private static ProblemDetail problem() {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN,
			"You are not a member of the requested workspace.");
		problem.setTitle("Workspace access denied");
		return problem;
	}

}
