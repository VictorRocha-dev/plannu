package com.yelvo.plannu.planning.internal.dto;

import com.yelvo.plannu.planning.internal.rules.BudgetMonths.Figures;
import com.yelvo.plannu.planning.internal.rules.BudgetMonths.FreeStatus;
import com.yelvo.plannu.planning.internal.rules.BudgetMonths.PartStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(description = "A month of the budget: planned against paid (usedCents), with what is still to be paid apart "
	+ "(pendingCents), per part and in \"Livre\". The month of an "
	+ "expense is the one of its date: a card purchase counts when it was made, each installment in its own month.")
public record BudgetMonthResponse(
	@Schema(description = "YYYY-MM", example = "2026-12") String month,
	@Schema(description = "This month has values of its own.") boolean adjusted,
	BudgetPlanResponse plan,
	@Schema(description = "What is organized in this month.") long totalCents,
	List<PartStatus> parts,
	FreeStatus free,
	@Schema(description = "The total minus the savings part and everything paid that counts.") long availableCents,
	@Schema(description = "availableCents minus what is still to be paid.") long availableAfterPendingCents,
	@Schema(description = "Spending of the month in no part, paid or not.") long unplacedCents) {

	public static BudgetMonthResponse of(String month, boolean adjusted, BudgetPlanResponse plan, Figures figures) {
		return new BudgetMonthResponse(month, adjusted, plan, figures.totalCents(), figures.parts(), figures.free(),
			figures.availableCents(), figures.availableAfterPendingCents(), figures.unplacedCents());
	}

}
