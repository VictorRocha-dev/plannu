package com.yelvo.plannu.ledger.internal.entities;

import jakarta.persistence.Embeddable;
import java.util.UUID;

@Embeddable
public record TransactionTagId(UUID transactionId, UUID tagId) {
}
