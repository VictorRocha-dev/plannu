package com.yelvo.plannu.identity.internal;

import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.identity.WorkspaceRef;

/**
 * Everything resolved for one authenticated request.
 */
record RequestIdentity(UserRef user, WorkspaceRef workspace) {
}
