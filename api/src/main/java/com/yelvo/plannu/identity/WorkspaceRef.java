package com.yelvo.plannu.identity;

import java.util.UUID;

/**
 * The workspace a request works in, and the role of the signed-in user inside it.
 */
public record WorkspaceRef(UUID id, String name, WorkspaceRole role) {
}
