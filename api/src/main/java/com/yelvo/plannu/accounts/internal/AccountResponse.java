package com.yelvo.plannu.accounts.internal;

import com.yelvo.plannu.accounts.AccountBalance;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

record AccountResponse(UUID id, String name, @Schema(nullable = true) String institution, AccountKind kind,
		@Schema(nullable = true) String color, boolean archived, boolean includeInTotal, int position,
		@Schema(description = "Balance of the paid transactions, in cents.") long balanceCents,
		@Schema(description = "Balance counting what is still pending until the end of the viewed month "
			+ "(the `until` parameter), in cents.")
		long forecastCents) {

	static AccountResponse from(Account account, AccountBalance balance) {
		return new AccountResponse(account.id, account.name, account.institution, account.kind, account.color,
			account.archived, account.includeInTotal, account.position, balance.balanceCents(), balance.forecastCents());
	}

}
