package com.yelvo.plannu.identity.internal.providers;

/**
 * Keycloak did not do what was asked. The message never carries what Keycloak answered (it can name the person).
 */
public class IdentityProviderException extends RuntimeException {


	public IdentityProviderException(String message) {
		super(message);
	}

}
