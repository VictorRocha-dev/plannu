package com.yelvo.plannu.catalog.internal.controllers;

import com.yelvo.plannu.catalog.internal.dto.ArchiveRequest;
import com.yelvo.plannu.catalog.internal.dto.CategoryRequest;
import com.yelvo.plannu.catalog.internal.dto.CategoryResponse;
import com.yelvo.plannu.catalog.internal.services.CategoryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/categories")
@Tag(name = "Categories")
@ApiResponse(responseCode = "400", description = "Invalid body or business rule; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class CategoryController {

	private final CategoryService categories;

	CategoryController(CategoryService categories) {
		this.categories = categories;
	}

	@GetMapping
	@Operation(summary = "List categories",
		description = "Flat list ordered by kind and name; subcategories point at their main category by parentId. "
			+ "Includes the system categories (created on first use).")
	List<CategoryResponse> list(@RequestParam(defaultValue = "false") boolean includeArchived) {
		return categories.list(includeArchived);
	}

	@GetMapping("/{id}")
	@Operation(summary = "Get a category")
	@ApiResponse(responseCode = "404", description = "No such category in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	CategoryResponse get(@PathVariable UUID id) {
		return categories.get(id);
	}

	@PostMapping
	@Operation(summary = "Create a category")
	@ApiResponse(responseCode = "201", description = "Created; Location points at the new category")
	ResponseEntity<CategoryResponse> create(@Valid @RequestBody CategoryRequest request) {
		CategoryResponse created = categories.create(request);
		return ResponseEntity.created(URI.create("/categories/" + created.id())).body(created);
	}

	@PutMapping("/{id}")
	@Operation(summary = "Replace a category", description = "The kind is fixed at creation and ignored here.")
	@ApiResponse(responseCode = "404", description = "No such category in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "System category",
		content = @Content(mediaType = "application/problem+json"))
	CategoryResponse update(@PathVariable UUID id, @Valid @RequestBody CategoryRequest request) {
		return categories.update(id, request);
	}

	@PatchMapping("/{id}")
	@Operation(summary = "Archive or restore a category")
	@ApiResponse(responseCode = "404", description = "No such category in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "System category",
		content = @Content(mediaType = "application/problem+json"))
	CategoryResponse archive(@PathVariable UUID id, @Valid @RequestBody ArchiveRequest request) {
		return categories.archive(id, request.archived());
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "Delete a category",
		description = "Its subcategories become main categories; its transactions move to moveTo or lose the category.")
	@ApiResponse(responseCode = "404", description = "No such category in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "System category",
		content = @Content(mediaType = "application/problem+json"))
	void delete(@PathVariable UUID id,
			@RequestParam(required = false) @Parameter(description = "Category that receives the transactions") UUID moveTo) {
		categories.delete(id, moveTo);
	}

}
