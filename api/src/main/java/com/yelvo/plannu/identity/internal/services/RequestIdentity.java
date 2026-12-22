package com.yelvo.plannu.identity.internal.services;

import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.identity.internal.entities.UserAccount;
import com.yelvo.plannu.identity.WorkspaceRef;

/**
 * Everything resolved for one authenticated request.
 */
record RequestIdentity(UserRef user, WorkspaceRef workspace, UserAccount account) {
}
