package com.yelvo.plannu.ledger.internal;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * Metadata of a file of a transaction; the content is in the file store under storageKey.
 */
@Entity
@Table(name = "attachments")
class Attachment {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	UUID id;

	@TenantId
	UUID workspaceId;

	UUID transactionId;

	String name;

	String mime;

	long size;

	String storageKey;

	Instant createdAt = Instant.now();

	protected Attachment() {
	}

	Attachment(UUID transactionId, String name, String mime, long size) {
		this.transactionId = transactionId;
		this.name = name;
		this.mime = mime;
		this.size = size;
	}

}
