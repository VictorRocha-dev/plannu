package com.yelvo.plannu.identity;

import java.util.Optional;

/**
 * The workspace of the request being handled: the one named by the X-Workspace-Id header, or the user's personal one.
 * Other modules depend on this interface only; they never read the header or the token themselves.
 */
public interface CurrentWorkspace {

	/**
	 * @return the workspace, or empty outside an authenticated request (health probes, background work)
	 */
	Optional<WorkspaceRef> find();

	/**
	 * @return the workspace of an authenticated request
	 * @throws IllegalStateException when called outside one
	 */
	default WorkspaceRef require() {
		return find().orElseThrow(() -> new IllegalStateException("No workspace bound to this request"));
	}

}
