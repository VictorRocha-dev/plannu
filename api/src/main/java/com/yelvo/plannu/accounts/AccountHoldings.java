package com.yelvo.plannu.accounts;

import java.util.UUID;

/**
 * What the accounts module needs to know about the investments held in an account. The investments module implements it:
 * accounts declares the need and does not depend on investments (Dependency Inversion), so the modules stay acyclic.
 */
public interface AccountHoldings {

	/** Whether any investment is held in the account. */
	boolean holdsInvestments(UUID accountId);

}
