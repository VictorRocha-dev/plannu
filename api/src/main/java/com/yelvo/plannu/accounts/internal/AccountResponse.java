package com.yelvo.plannu.accounts.internal;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

record AccountResponse(UUID id, String name, @Schema(nullable = true) String institution, AccountKind kind,
		@Schema(nullable = true) String color, boolean archived, boolean includeInTotal, int position,
		// TODO(phase 3): sum the transactions of the account (see repo.ts listAccounts). Always 0 until then.
		@Schema(description = "Balance of the paid transactions, in cents. Always 0 until transactions are migrated.")
		long balanceCents,
		@Schema(description = "Balance counting what is still pending until the end of the month, in cents. "
			+ "Always 0 until transactions are migrated.")
		long forecastCents) {

	static AccountResponse from(Account account) {
		return new AccountResponse(account.id, account.name, account.institution, account.kind, account.color,
			account.archived, account.includeInTotal, account.position, 0, 0);
	}

}
