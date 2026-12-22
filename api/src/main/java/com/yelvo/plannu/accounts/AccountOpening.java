package com.yelvo.plannu.accounts;

import java.util.UUID;

/**
 * Opens accounts on behalf of other modules (the emergency reserve opens one of its own).
 */
public interface AccountOpening {

	/**
	 * Creates an account of kind OTHER at the end of the list, with an opening balance posted today when it is not zero.
	 *
	 * @return the id of the new account
	 */
	UUID open(String name, String institution, String color, boolean includeInTotal, long openingBalanceCents);

	/** Creates an account of kind INVESTMENT out of the Saldo Geral, at the end of the list, with no opening balance. */
	UUID openForInvestments(String name, String institution, String color);

}
