package com.yelvo.plannu.identity;

import java.util.UUID;

/**
 * The signed-in user, as known by the API (not the Keycloak subject). The personal workspace is where the account's own
 * data lives, such as its subscription.
 */
public record UserRef(UUID id, String email, String name, UUID personalWorkspaceId) {
}
