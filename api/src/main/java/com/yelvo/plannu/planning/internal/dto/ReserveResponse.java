package com.yelvo.plannu.planning.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Schema(description = "The emergency reserve with what the app works out of it.")
public record ReserveResponse(
	Plan plan,
	@Schema(description = "Balance of the linked accounts plus the extra amount, in cents.") long currentCents,
	List<AccountResponse> accounts,
	@Schema(description = "Estimated yield not posted yet, before taxes, in cents.") long pendingYieldCents) {

	public record Plan(long targetCents, long extraCents, List<UUID> accountIds, YieldKind yieldKind, double cdiShare,
			double cdiRate, double fixedRate, PlanMode planMode, long monthlyCents,
			@Schema(nullable = true) String targetMonth,
			@Schema(description = "Custom steps; null = generated from the target.", nullable = true) List<Long> milestones,
			@Schema(description = "Highest step already celebrated, in cents.") long celebratedCents,
			@Schema(description = "Yield is counted from the day after this one.") LocalDate yieldSince) {
	}

	@Schema(name = "ReserveAccountResponse")
	public record AccountResponse(UUID id, String name, @Schema(nullable = true) String institution,
			@Schema(nullable = true) String color, long balanceCents, boolean includeInTotal) {
	}

}
