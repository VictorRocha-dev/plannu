package com.yelvo.plannu.ledger.internal;

import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.TenantId;

@Entity
@Table(name = "transaction_tags")
class TransactionTag {

	@EmbeddedId
	TransactionTagId id;

	@TenantId
	UUID workspaceId;

	protected TransactionTag() {
	}

	TransactionTag(UUID transactionId, UUID tagId) {
		this.id = new TransactionTagId(transactionId, tagId);
	}

}
