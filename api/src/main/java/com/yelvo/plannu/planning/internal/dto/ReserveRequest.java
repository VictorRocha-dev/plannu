package com.yelvo.plannu.planning.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

@Schema(description = "The emergency reserve as the user sets it up. Rates are fractions: 0.1365 is 13,65% a year.")
public record ReserveRequest(
	@Schema(description = "What the user wants to have saved, in cents.")
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = -Cents.MAX, message = ValidationMessages.INVALID_INPUT)
	@Max(value = Cents.MAX, message = ValidationMessages.INVALID_INPUT) Long targetCents,
	@Schema(description = "Money kept outside the linked accounts, in cents.")
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = -Cents.MAX, message = ValidationMessages.INVALID_INPUT)
	@Max(value = Cents.MAX, message = ValidationMessages.INVALID_INPUT) Long extraCents,
	@Schema(description = "Accounts whose balance counts toward the reserve.")
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 100, message = ValidationMessages.INVALID_INPUT)
	List<@NotNull(message = ValidationMessages.INVALID_INPUT) UUID> accountIds,
	@NotNull(message = ValidationMessages.INVALID_INPUT) YieldKind yieldKind,
	@Schema(description = "Share of the CDI, for CDI: 1 is 100%. At most 5.")
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@DecimalMin(value = "-1", message = ValidationMessages.INVALID_INPUT)
	@DecimalMax(value = "100", message = ValidationMessages.INVALID_INPUT) Double cdiShare,
	@Schema(description = "CDI a year, for CDI. At most 1 (100%).")
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@DecimalMin(value = "-1", message = ValidationMessages.INVALID_INPUT)
	@DecimalMax(value = "100", message = ValidationMessages.INVALID_INPUT) Double cdiRate,
	@Schema(description = "Rate a year, for FIXED. At most 1 (100%).")
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@DecimalMin(value = "-1", message = ValidationMessages.INVALID_INPUT)
	@DecimalMax(value = "100", message = ValidationMessages.INVALID_INPUT) Double fixedRate,
	@NotNull(message = ValidationMessages.INVALID_INPUT) PlanMode planMode,
	@Schema(description = "Planned deposit a month, in cents.")
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = -Cents.MAX, message = ValidationMessages.INVALID_INPUT)
	@Max(value = Cents.MAX, message = ValidationMessages.INVALID_INPUT) Long monthlyCents,
	@Schema(description = "YYYY-MM to reach the target, for plan mode DATE.", nullable = true, requiredMode = Schema.RequiredMode.NOT_REQUIRED, example = "2027-12")
	@Pattern(regexp = "^[0-9]{4}-[0-9]{2}$", message = ValidationMessages.INVALID_INPUT) String targetMonth,
	@Schema(description = "Custom steps in cents (at most 30); null = generated from the target.", nullable = true, requiredMode = Schema.RequiredMode.NOT_REQUIRED)
	@Size(max = 60, message = ValidationMessages.INVALID_INPUT)
	List<@NotNull(message = ValidationMessages.INVALID_INPUT) @Min(value = -Cents.MAX, message = ValidationMessages.INVALID_INPUT)
		@Max(value = Cents.MAX, message = ValidationMessages.INVALID_INPUT) Long> milestones) {
}
