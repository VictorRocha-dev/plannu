package com.yelvo.plannu.identity;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * Where an account is in its life.
 */
@Schema(description = "ACTIVE: normal. DELETION_SCHEDULED: the person asked to delete it and can still restore it. "
	+ "DELETING: the server has started deleting it and it cannot be restored any more.")
public enum AccountState {
	ACTIVE,
	DELETION_SCHEDULED,
	DELETING
}
