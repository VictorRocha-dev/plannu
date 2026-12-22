package com.yelvo.plannu.billing.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

public record WebhookResponse(boolean received,
		@Schema(description = "APPLIED, IGNORED (not about a subscription of ours) or DUPLICATE (already handled)") String outcome) {
}
