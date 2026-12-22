package com.yelvo.plannu.identity.internal.entities;

import com.yelvo.plannu.identity.UserRef;
import java.time.Instant;
import java.util.UUID;

/**
 * An account the job took to delete.
 *
 * @param subject the Keycloak user id, the only way left to find the login
 * @param reference the random id of this deletion, the only name it has in logs and in the audit line
 * @param attempts how many times the job took it, this one included
 * @param identityRemovedAt when the login was removed from Keycloak, or null if not yet
 */
public record DueDeletion(UserRef user, String subject, UUID reference, int attempts, Instant identityRemovedAt) {
}
