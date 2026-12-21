package com.yelvo.plannu.planning.internal.dto;

import com.yelvo.plannu.planning.internal.entities.Budget;
import com.yelvo.plannu.planning.internal.entities.BudgetPart;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;

@Schema(description = "The plan of the budget: the amount to organize in a month and its parts, in order.")
public record BudgetPlanResponse(long totalCents, List<PartResponse> parts) {

	public record PartResponse(UUID id, String name, String icon, String color, PartKind kind, long amountCents) {

		static PartResponse from(BudgetPart part) {
			return new PartResponse(part.id, part.name, part.icon, part.color, part.kind, part.amountCents);
		}

	}

	public static BudgetPlanResponse from(Budget budget, List<BudgetPart> parts) {
		return new BudgetPlanResponse(budget.totalCents, parts.stream().map(PartResponse::from).toList());
	}

}
