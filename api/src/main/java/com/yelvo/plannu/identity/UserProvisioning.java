package com.yelvo.plannu.identity;

/**
 * Creates the user of a Keycloak subject and its personal workspace when they do not exist yet, and answers them when
 * they do. The same call the first authenticated request makes, for work that has to prepare an account before anyone
 * signs in (the example account of the demo).
 */
public interface UserProvisioning {

	UserRef provision(String subject, String email, String name);

}
