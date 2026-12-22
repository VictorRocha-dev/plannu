package com.yelvo.plannu.billing.internal.dto;

import com.yelvo.plannu.billing.Plan;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

public record SubscribeRequest(
		@Schema(description = "A plan listed in GET /billing; one that is not offered answers 400") @NotNull(message = "Escolha o plano.") Plan plan,
		@Schema(nullable = true, description = "Needed only the first time (to create the customer in Asaas). Sent to Asaas, never stored.")
		String cpf) {
}
