package com.yelvo.plannu.planning.internal.entities;

import jakarta.persistence.Embeddable;
import java.util.UUID;

@Embeddable
public record BudgetMonthPartId(UUID partId, String month) {
}
