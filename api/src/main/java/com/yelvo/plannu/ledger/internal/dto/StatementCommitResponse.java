package com.yelvo.plannu.ledger.internal.dto;

import java.util.UUID;

public record StatementCommitResponse(UUID batchId, int count) {
}
