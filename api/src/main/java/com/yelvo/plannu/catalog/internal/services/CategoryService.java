package com.yelvo.plannu.catalog.internal.services;

import com.yelvo.plannu.catalog.CategoryLookup;
import com.yelvo.plannu.catalog.CategoryUsage;
import com.yelvo.plannu.catalog.SystemCategories;
import com.yelvo.plannu.catalog.SystemCategory;
import com.yelvo.plannu.catalog.internal.dto.CategoryRequest;
import com.yelvo.plannu.catalog.internal.dto.CategoryResponse;
import com.yelvo.plannu.catalog.internal.entities.Category;
import com.yelvo.plannu.catalog.internal.entities.CategoryKind;
import com.yelvo.plannu.catalog.internal.repositories.CategoryRepository;
import com.yelvo.plannu.shared.web.ProblemException;
import com.yelvo.plannu.shared.web.ValidationMessages;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class CategoryService implements SystemCategories, CategoryLookup {

	private static final String NOT_FOUND = "Categoria não encontrada.";
	private static final String SYSTEM_CATEGORY = "Esta categoria é do sistema e não pode ser alterada.";

	private final CategoryRepository categories;
	private final CategoryUsage usage;

	CategoryService(CategoryRepository categories, CategoryUsage usage) {
		this.categories = categories;
		this.usage = usage;
	}

	public List<CategoryResponse> list(boolean includeArchived) {
		ensureSystemCategories();
		List<Category> found = categories.list(includeArchived);
		Map<UUID, Long> counts = usage.counts(found.stream().map(c -> c.id).toList());
		return found.stream().map(c -> CategoryResponse.from(c, counts.getOrDefault(c.id, 0L))).toList();
	}

	public CategoryResponse get(UUID id) {
		return respond(find(id));
	}

	public CategoryResponse create(CategoryRequest request) {
		if (request.kind() == CategoryKind.SYSTEM) {
			// System categories are created by the application only.
			throw ProblemException.invalid("kind", ValidationMessages.INVALID_INPUT);
		}
		validateParent(request.parentId(), request.kind(), null);
		Category category = new Category(request.name().trim(), request.kind(), normalizeColor(request.color()),
			request.icon(), request.parentId());
		return respond(categories.save(category));
	}

	public CategoryResponse update(UUID id, CategoryRequest request) {
		Category category = find(id);
		rejectSystem(category);
		// The kind is fixed at creation, so the parent is checked against the stored one.
		validateParent(request.parentId(), category.kind, id);
		category.name = request.name().trim();
		category.color = normalizeColor(request.color());
		category.icon = request.icon();
		category.parentId = request.parentId();
		return respond(category);
	}

	public CategoryResponse archive(UUID id, boolean archived) {
		Category category = find(id);
		rejectSystem(category);
		category.archived = archived;
		return respond(category);
	}

	/**
	 * Removes a category. Its subcategories become main categories (a database rule), and its transactions move
	 * to {@code moveTo}, or lose the category when it is null.
	 */
	public void delete(UUID id, UUID moveTo) {
		Category category = find(id);
		rejectSystem(category);
		if (moveTo != null) {
			if (moveTo.equals(id)) {
				throw ProblemException.invalid("moveTo", "Escolha outra categoria para receber os lançamentos.");
			}
			if (!categories.existsById(moveTo)) {
				throw ProblemException.invalid("moveTo", "Categoria de destino não encontrada.");
			}
		}
		// The budget is split into parts and an expense picks its part: no budget line points at a category, so what
		// moves with the transactions is their place in the budget.
		usage.reassign(id, moveTo);
		categories.delete(category);
	}

	@Override
	@Transactional(readOnly = true)
	public boolean exists(UUID id) {
		return categories.existsById(id);
	}

	@Override
	@Transactional(readOnly = true)
	public Set<UUID> withSubcategories(Collection<UUID> ids) {
		return ids.isEmpty() ? Set.of() : Set.copyOf(categories.idsWithSubcategories(ids));
	}

	@Override
	@Transactional(readOnly = true)
	public Set<UUID> activeIds(boolean income) {
		return Set.copyOf(categories.activeIdsOfKind(income ? CategoryKind.INCOME : CategoryKind.EXPENSE));
	}

	@Override
	public UUID idOf(SystemCategory category) {
		ensureSystemCategories();
		return categories.findBySystemKey(category.key()).orElseThrow().id;
	}

	/** Idempotent and safe under concurrent first requests (ON CONFLICT DO NOTHING on the unique key). */
	private void ensureSystemCategories() {
		if (categories.countBySystemKeyIsNotNull() >= SystemCategory.values().length) {
			return;
		}
		for (SystemCategory system : SystemCategory.values()) {
			categories.insertSystemCategory(system.displayName(), system.kind(), system.color(), system.icon(), system.key());
		}
	}

	private CategoryResponse respond(Category category) {
		return CategoryResponse.from(category, usage.counts(List.of(category.id)).getOrDefault(category.id, 0L));
	}

	private Category find(UUID id) {
		return categories.findById(id).orElseThrow(() -> ProblemException.notFound(NOT_FOUND));
	}

	private static void rejectSystem(Category category) {
		if (category.isSystem()) {
			throw ProblemException.conflict(SYSTEM_CATEGORY);
		}
	}

	/** One level only: a subcategory has a main category of the same kind that is not itself a subcategory. */
	private void validateParent(UUID parentId, CategoryKind kind, UUID selfId) {
		if (parentId == null) {
			return;
		}
		Category parent = categories.findById(parentId).orElse(null);
		if (parent == null || parent.kind != kind) {
			throw ProblemException.invalid("parentId", "A categoria principal precisa ser do mesmo tipo.");
		}
		if (parent.parentId != null) {
			throw ProblemException.invalid("parentId", "Subcategorias não podem ter subcategorias.");
		}
		if (selfId != null && parentId.equals(selfId)) {
			throw ProblemException.invalid("parentId", "Uma categoria não pode ser subcategoria dela mesma.");
		}
		// The old code let a category that has subcategories become one itself, leaving two levels below it.
		if (selfId != null && categories.existsByParentId(selfId)) {
			throw ProblemException.invalid("parentId", "Subcategorias não podem ter subcategorias.");
		}
	}

	private static String normalizeColor(String color) {
		return color.replace("#", "").toLowerCase();
	}

}
