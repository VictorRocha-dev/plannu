package com.yelvo.plannu.billing;

/**
 * Why an account has full access without paying. Worked out at every check, never stored as a subscription status, so ending
 * the reason ends the courtesy and leaves whatever the person paid for untouched.
 */
public enum Courtesy {
	/** The token holds the realm role plannu-admin (and was issued to the web app): the owner of the server. */
	OWNER,
	/** The verified e-mail has a grant made in the admin panel. */
	GRANTED,
	/** The verified e-mail is in plannu.billing.comp-emails (a bootstrap list in the configuration). */
	CONFIGURATION
}
