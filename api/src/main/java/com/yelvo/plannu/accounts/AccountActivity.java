package com.yelvo.plannu.accounts;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * What the accounts module needs to know about the transactions of an account. The ledger module implements it:
 * accounts declares the need and does not depend on ledger (Dependency Inversion), so the modules stay acyclic.
 */
public interface AccountActivity {

	/**
	 * Balances of the given accounts of the current workspace. Accounts without transactions are present with zero.
	 *
	 * @param until the forecast counts pending transactions dated up to this day
	 */
	Map<UUID, AccountBalance> balances(Collection<UUID> accountIds, LocalDate until);

	/** Whether any transaction (as source or as destination of a transfer) uses the account. */
	boolean hasTransactions(UUID accountId);

	/** Posts the "Saldo inicial" adjustment of a new account, dated today. Does nothing for zero. */
	void recordOpeningBalance(UUID accountId, long cents);

}
