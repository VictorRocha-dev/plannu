package com.yelvo.plannu.catalog.internal;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

record TagResponse(UUID id, String name,
		@Schema(description = "How many transactions carry the tag.") long usage) {

	static TagResponse from(Tag tag, long usage) {
		return new TagResponse(tag.id, tag.name, usage);
	}

}
