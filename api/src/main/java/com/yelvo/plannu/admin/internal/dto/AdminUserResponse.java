package com.yelvo.plannu.admin.internal.dto;

import com.yelvo.plannu.billing.Courtesy;
import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.SubscriptionStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

@Schema(description = "A person and how much they use Plannu. Counts and bytes only: never an amount, a balance, a description or a file name.")
public record AdminUserResponse(UUID id, String name, String email, Instant createdAt,
		@Schema(nullable = true, description = "Updated at most once an hour") Instant lastSeenAt,
		@Schema(nullable = true) Plan plan, @Schema(nullable = true) SubscriptionStatus status,
		@Schema(nullable = true, description = "When the paid period ends") Instant endsAt,
		@Schema(description = "Transactions in the personal workspace") long transactions,
		@Schema(description = "Size of the attachments in the personal workspace") long attachmentBytes,
		@Schema(nullable = true, description = "Where free access comes from: OWNER (admin role seen on the account), GRANTED (panel), "
			+ "CONFIGURATION (comp-emails); empty: none") Courtesy courtesy) {
}
