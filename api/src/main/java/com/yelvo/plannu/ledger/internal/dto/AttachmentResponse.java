package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.ledger.internal.entities.Attachment;
import java.time.Instant;
import java.util.UUID;

public record AttachmentResponse(UUID id, UUID transactionId, String name, String mime, long size, Instant createdAt) {

	public static AttachmentResponse from(Attachment attachment) {
		return new AttachmentResponse(attachment.id, attachment.transactionId, attachment.name, attachment.mime,
			attachment.size, attachment.createdAt);
	}

}
