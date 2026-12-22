package com.yelvo.plannu.identity;

import java.util.UUID;
import java.util.function.Supplier;

/**
 * Runs code scoped to a workspace other than the one of the request. A database transaction is scoped to the workspace
 * when it begins, so a transaction must start inside {@code action}, not before it.
 * For the few jobs that have to work on an account's own workspace whatever workspace the request names (the subscription
 * of the signed-in user) or on a workspace found some other way (an Asaas webhook, which has no user).
 */
public interface WorkspaceScope {

	<T> T callIn(UUID workspaceId, Supplier<T> action);

}
