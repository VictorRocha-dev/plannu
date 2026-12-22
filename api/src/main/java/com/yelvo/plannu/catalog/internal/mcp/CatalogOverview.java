package com.yelvo.plannu.catalog.internal.mcp;

import com.yelvo.plannu.catalog.internal.dto.CategoryResponse;
import com.yelvo.plannu.catalog.internal.entities.CategoryKind;
import com.yelvo.plannu.catalog.internal.services.CategoryService;
import com.yelvo.plannu.catalog.internal.services.TagService;
import com.yelvo.plannu.mcp.OverviewSection;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/** How many categories (without the ones of the app) and tags there are, in plannu_overview. */
@Component
class CatalogOverview implements OverviewSection {

	private final CategoryService categories;
	private final TagService tags;

	CatalogOverview(CategoryService categories, TagService tags) {
		this.categories = categories;
		this.tags = tags;
	}

	@Override
	public String name() {
		return "catalog";
	}

	@Override
	public Object read() {
		List<CategoryResponse> own = categories.list(false).stream().filter(c -> c.systemKey() == null).toList();
		return Map.of("expenseCategoryCount", own.stream().filter(c -> c.kind() == CategoryKind.EXPENSE).count(),
			"incomeCategoryCount", own.stream().filter(c -> c.kind() == CategoryKind.INCOME).count(), "tagCount", tags.list().size());
	}

}
