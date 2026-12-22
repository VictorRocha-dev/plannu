package com.yelvo.plannu.billing;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Schema(description = "Free access given to an e-mail address. It works from the next check of that person, account or not.")
public record CourtesyGrant(UUID id,
		@Schema(description = "Normalised: trimmed, lower case") String email,
		@Schema(nullable = true) String note,
		@Schema(nullable = true, description = "Last day of the free access; empty: no end") LocalDate endsOn,
		Instant createdAt,
		@Schema(description = "Who granted it") String createdBy,
		@Schema(description = "A person with this e-mail already has an account") boolean inUse,
		@Schema(description = "That account has its own paid subscription: the grant does not touch or cancel it; warn on the screen") boolean payingToo,
		@Schema(description = "false once the end date has passed") boolean active,
		@Schema(nullable = true, description = "Status of that paid subscription") SubscriptionStatus paidStatus,
		@Schema(nullable = true, description = "Last day of that paid subscription's period") LocalDate paidUntil) {
}
