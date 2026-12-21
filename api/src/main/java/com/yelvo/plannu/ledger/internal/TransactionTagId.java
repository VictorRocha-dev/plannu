package com.yelvo.plannu.ledger.internal;

import jakarta.persistence.Embeddable;
import java.util.UUID;

@Embeddable
record TransactionTagId(UUID transactionId, UUID tagId) {
}
