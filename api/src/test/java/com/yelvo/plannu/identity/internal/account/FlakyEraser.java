package com.yelvo.plannu.identity.internal.account;

import com.yelvo.plannu.identity.WorkspaceDataEraser;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * A module that fails on demand, last in the order: what the job does when erasing breaks after the other modules already did.
 */
public class FlakyEraser implements WorkspaceDataEraser {

	public volatile boolean failing;

	@Override
	public Collection<String> tables() {
		return List.of();
	}

	@Override
	public void erase(UUID workspaceId) {
		if (failing) {
			throw new IllegalStateException("The disk is full");
		}
	}

}
