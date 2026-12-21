package com.yelvo.plannu.catalog.internal.dto;

import com.yelvo.plannu.catalog.internal.entities.Tag;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

public record TagResponse(UUID id, String name,
		@Schema(description = "How many transactions carry the tag.") long usage) {

	public static TagResponse from(Tag tag, long usage) {
		return new TagResponse(tag.id, tag.name, usage);
	}

}
