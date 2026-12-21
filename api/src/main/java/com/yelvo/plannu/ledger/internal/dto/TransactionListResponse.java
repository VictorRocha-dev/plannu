package com.yelvo.plannu.ledger.internal.dto;

import java.util.List;

public record TransactionListResponse(List<TransactionResponse> items, TransactionTotals totals) {
}
