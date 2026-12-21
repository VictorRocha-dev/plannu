package com.yelvo.plannu.identity;

import java.util.UUID;

/**
 * The signed-in user, as known by the API (not the Keycloak subject).
 */
public record UserRef(UUID id, String email, String name) {
}
