package com.yelvo.plannu.accounts;

/**
 * Balance of an account in cents.
 *
 * @param balanceCents what the paid transactions add up to
 * @param forecastCents the same counting what is still pending until the end of the viewed period
 */
public record AccountBalance(long balanceCents, long forecastCents) {

	public static final AccountBalance ZERO = new AccountBalance(0, 0);

}
