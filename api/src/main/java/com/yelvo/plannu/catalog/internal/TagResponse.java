package com.yelvo.plannu.catalog.internal;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

record TagResponse(UUID id, String name,
		// TODO(phase 3): count the transactions that carry the tag (transaction_tags). Always 0 until then.
		@Schema(description = "How many transactions carry the tag. Always 0 until transactions are migrated.")
		long usage) {

	static TagResponse from(Tag tag) {
		return new TagResponse(tag.id, tag.name, 0);
	}

}
