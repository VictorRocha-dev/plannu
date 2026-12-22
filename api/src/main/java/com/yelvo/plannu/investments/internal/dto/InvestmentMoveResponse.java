package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.investments.internal.rules.MoveKind;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.UUID;

public record InvestmentMoveResponse(UUID id, MoveKind kind, LocalDate date, @Schema(nullable = true) Double quantity,
		@Schema(description = "Positive. On VALUE, what the investment was worth that day.") long amountCents, boolean closes,
		@Schema(description = "Sells: what the part sold had cost, fixed when it was registered.", nullable = true) Long costOutCents,
		@Schema(description = "Name of the account on the other side of the money.", nullable = true) String otherAccount,
		@Schema(description = "Sells only.", nullable = true) Long gainCents) {
}
