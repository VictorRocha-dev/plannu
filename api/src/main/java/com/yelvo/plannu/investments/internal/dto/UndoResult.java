package com.yelvo.plannu.investments.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "What undoing a batch removed.")
public record UndoResult(int moves, @Schema(description = "Investments left with nothing, removed too.") int investments) {
}
