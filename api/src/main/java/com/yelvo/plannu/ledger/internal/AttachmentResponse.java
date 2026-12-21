package com.yelvo.plannu.ledger.internal;

import java.time.Instant;
import java.util.UUID;

record AttachmentResponse(UUID id, UUID transactionId, String name, String mime, long size, Instant createdAt) {

	static AttachmentResponse from(Attachment attachment) {
		return new AttachmentResponse(attachment.id, attachment.transactionId, attachment.name, attachment.mime,
			attachment.size, attachment.createdAt);
	}

}
