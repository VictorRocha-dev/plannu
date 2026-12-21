package com.yelvo.plannu.planning;

import java.time.LocalDate;
import java.util.UUID;

/**
 * A transaction that changed the balance of the reserve accounts.
 *
 * @param type the type of the transaction (EXPENSE, INCOME, TRANSFER, ADJUSTMENT...)
 * @param reserveKind null when it was not made on the reserve page
 * @param otherAccountId the account on the other side of a transfer
 * @param cents positive = money into the reserve accounts
 * @param balanceCents the balance of the reserve accounts after it
 */
public record ReserveMovementRow(UUID id, LocalDate date, String description, String type, ReserveKind reserveKind,
		WithdrawReason reason, String notes, UUID otherAccountId, long cents, long balanceCents) {
}
