package com.yelvo.plannu.admin.internal.dto;

import com.yelvo.plannu.billing.CancelReason;
import com.yelvo.plannu.billing.Plan;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;

@Schema(description = "What someone said when canceling. It never says who.")
public record CancellationFeedbackResponse(LocalDate day, @Schema(nullable = true) Plan plan, @Schema(nullable = true) CancelReason reason,
		@Schema(nullable = true) String comment) {
}
