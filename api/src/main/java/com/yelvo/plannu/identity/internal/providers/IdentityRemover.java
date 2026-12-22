package com.yelvo.plannu.identity.internal.providers;

/**
 * Removes a person's login from the identity provider (Keycloak), with the sessions it holds. The only thing that reaches
 * that network; tests replace it.
 */
public interface IdentityRemover {

	/** False when this server was not given the credentials: account deletion is then refused instead of half done. */
	boolean configured();

	/**
	 * Deletes the user and ends their sessions. A user that is already gone is not an error (the job repeats this).
	 *
	 * @param subject the {@code sub} of the token: the Keycloak user id
	 * @throws IdentityProviderException when Keycloak cannot be reached or refuses
	 */
	void remove(String subject);

}
