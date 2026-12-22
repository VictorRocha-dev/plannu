package com.yelvo.plannu.ledger.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "How many transactions a removal took: the row, or the rows of its series by scope.")
public record DeletedResponse(int deleted) {
}
