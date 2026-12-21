package com.yelvo.plannu.ledger.internal;

import java.util.List;

record TransactionListResponse(List<TransactionResponse> items, TransactionTotals totals) {
}
