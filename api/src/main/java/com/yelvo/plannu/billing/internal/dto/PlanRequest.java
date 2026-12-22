package com.yelvo.plannu.billing.internal.dto;

import com.yelvo.plannu.billing.Plan;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

public record PlanRequest(@Schema(description = "A plan listed in GET /billing; valid from the next period on") @NotNull(message = "Escolha o plano.") Plan plan) {
}
