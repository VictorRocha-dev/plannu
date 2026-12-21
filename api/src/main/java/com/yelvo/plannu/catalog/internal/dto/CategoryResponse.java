package com.yelvo.plannu.catalog.internal.dto;

import com.yelvo.plannu.catalog.internal.entities.Category;
import com.yelvo.plannu.catalog.internal.entities.CategoryKind;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

@Schema(description = "A category. Subcategories are listed flat, pointing at their main category by parentId.")
public record CategoryResponse(UUID id, String name, CategoryKind kind, String color, String icon,
		@Schema(nullable = true) UUID parentId, boolean archived,
		@Schema(description = "Set on the categories the application relies on, which cannot be changed.", nullable = true)
		String systemKey,
		@Schema(description = "How many transactions use the category, to warn before deleting it.") long usage) {

	public static CategoryResponse from(Category category, long usage) {
		return new CategoryResponse(category.id, category.name, category.kind, category.color, category.icon,
			category.parentId, category.archived, category.systemKey, usage);
	}

}
