package com.yelvo.plannu.planning.internal.dto;

import com.yelvo.plannu.planning.ReserveKind;
import com.yelvo.plannu.planning.WithdrawReason;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.UUID;

@Schema(description = "A transaction that changed the balance of the reserve accounts.")
public record MovementResponse(UUID id, LocalDate date, String description,
		@Schema(description = "Type of the transaction: EXPENSE, INCOME, TRANSFER, ADJUSTMENT...") String type,
		@Schema(description = "Null when it was not made on the reserve page.", nullable = true) ReserveKind reserveKind,
		@Schema(nullable = true) WithdrawReason reason, @Schema(nullable = true) String notes,
		@Schema(description = "Name of the account on the other side of a transfer.", nullable = true) String otherAccount,
		@Schema(description = "Positive = money into the reserve accounts.") long cents,
		@Schema(description = "Balance of the reserve accounts after it.") long balanceCents) {
}
