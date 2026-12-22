package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

@Schema(description = "The other side of the money. ACCOUNT: a transfer with that account. HERE: it stays in the investment "
	+ "account, so no transfer. BEFORE: invested before Plannu, so the account grows by what it cost (buys only).")
public record MoneySide(@NotNull(message = ValidationMessages.INVALID_INPUT) SideType type,
		@Schema(description = "ACCOUNT only.", nullable = true, requiredMode = Schema.RequiredMode.NOT_REQUIRED) UUID accountId) {

	public static MoneySide here() {
		return new MoneySide(SideType.HERE, null);
	}

	public static MoneySide before() {
		return new MoneySide(SideType.BEFORE, null);
	}

}
