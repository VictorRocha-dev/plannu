package com.yelvo.plannu.planning.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "What was saved at the end of a month.")
public record ReserveMonthResponse(@Schema(example = "2026-12") String month, long balanceCents) {
}
