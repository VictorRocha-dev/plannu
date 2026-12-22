package com.yelvo.plannu.admin.internal.controllers;

import com.yelvo.plannu.admin.internal.dto.CancellationFeedbackResponse;
import com.yelvo.plannu.admin.internal.dto.SubscriptionSummaryResponse;
import com.yelvo.plannu.admin.internal.services.SubscriptionSummaryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/admin/subscriptions")
@Tag(name = "Admin")
@ApiResponse(responseCode = "403", description = "The token does not carry the plannu-admin role",
	content = @Content(mediaType = "application/problem+json"))
class AdminSubscriptionController {

	private final SubscriptionSummaryService summary;

	AdminSubscriptionController(SubscriptionSummaryService summary) {
		this.summary = summary;
	}

	@GetMapping("/summary")
	@Operation(summary = "Subscriptions at a glance",
		description = "Accounts per status, the expected monthly revenue, paid periods ending in 7 days and new accounts per day. "
			+ "Needs the realm role plannu-admin.")
	SubscriptionSummaryResponse summary() {
		return summary.summary();
	}

	@GetMapping("/cancellations")
	@Operation(summary = "What people said when canceling",
		description = "The 50 newest answers: the day, the plan, the reason and the comment, never who wrote them. Needs the realm role plannu-admin.")
	List<CancellationFeedbackResponse> cancellations() {
		return summary.cancellationFeedback();
	}

}
