package com.yelvo.plannu.planning;

import java.time.LocalDate;
import java.util.UUID;

/**
 * Money into or out of a reserve account.
 *
 * @param accountId the reserve account
 * @param otherAccountId the account on the other side; null for money from or to outside the app's accounts
 * @param reason withdrawals only
 */
public record ReserveMove(ReserveKind kind, long cents, UUID accountId, UUID otherAccountId, LocalDate date,
		WithdrawReason reason, String notes) {
}
