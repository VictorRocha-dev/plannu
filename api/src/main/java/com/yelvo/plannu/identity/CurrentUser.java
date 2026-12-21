package com.yelvo.plannu.identity;

import java.util.Optional;

/**
 * The user of the request being handled, created on the first authenticated request.
 */
public interface CurrentUser {

	/**
	 * @return the user, or empty outside an authenticated request
	 */
	Optional<UserRef> find();

	/**
	 * @return the user of an authenticated request
	 * @throws IllegalStateException when called outside one
	 */
	default UserRef require() {
		return find().orElseThrow(() -> new IllegalStateException("No user bound to this request"));
	}

}
