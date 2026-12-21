package com.yelvo.plannu.catalog.internal;

import com.yelvo.plannu.catalog.SystemCategories;
import com.yelvo.plannu.catalog.SystemCategory;
import com.yelvo.plannu.shared.web.ProblemException;
import com.yelvo.plannu.shared.web.ValidationMessages;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
class CategoryService implements SystemCategories {

	private static final String NOT_FOUND = "Categoria não encontrada.";
	private static final String SYSTEM_CATEGORY = "Esta categoria é do sistema e não pode ser alterada.";

	private final CategoryRepository categories;

	CategoryService(CategoryRepository categories) {
		this.categories = categories;
	}

	List<CategoryResponse> list(boolean includeArchived) {
		ensureSystemCategories();
		return categories.list(includeArchived).stream().map(CategoryResponse::from).toList();
	}

	CategoryResponse get(UUID id) {
		return CategoryResponse.from(find(id));
	}

	CategoryResponse create(CategoryRequest request) {
		if (request.kind() == CategoryKind.SYSTEM) {
			// System categories are created by the application only.
			throw ProblemException.invalid("kind", ValidationMessages.INVALID_INPUT);
		}
		validateParent(request.parentId(), request.kind(), null);
		Category category = new Category(request.name().trim(), request.kind(), normalizeColor(request.color()),
			request.icon(), request.parentId());
		return CategoryResponse.from(categories.save(category));
	}

	CategoryResponse update(UUID id, CategoryRequest request) {
		Category category = find(id);
		rejectSystem(category);
		// The kind is fixed at creation, so the parent is checked against the stored one.
		validateParent(request.parentId(), category.kind, id);
		category.name = request.name().trim();
		category.color = normalizeColor(request.color());
		category.icon = request.icon();
		category.parentId = request.parentId();
		return CategoryResponse.from(category);
	}

	CategoryResponse archive(UUID id, boolean archived) {
		Category category = find(id);
		rejectSystem(category);
		category.archived = archived;
		return CategoryResponse.from(category);
	}

	/**
	 * Removes a category. Its subcategories become main categories (a database rule), and its transactions move
	 * to {@code moveTo}, or lose the category when it is null.
	 */
	void delete(UUID id, UUID moveTo) {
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
		// TODO(phase 3): UPDATE transactions SET category_id = moveTo WHERE category_id = id (moveTo may be null)
		// before the delete, and drop the budget lines of the category with it.
		categories.delete(category);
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
