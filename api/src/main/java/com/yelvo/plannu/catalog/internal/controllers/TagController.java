package com.yelvo.plannu.catalog.internal.controllers;

import com.yelvo.plannu.catalog.internal.dto.TagRequest;
import com.yelvo.plannu.catalog.internal.dto.TagResponse;
import com.yelvo.plannu.catalog.internal.services.TagService;
import io.swagger.v3.oas.annotations.Operation;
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
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/tags")
@Tag(name = "Tags")
@ApiResponse(responseCode = "400", description = "Invalid body; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class TagController {

	private final TagService tags;

	TagController(TagService tags) {
		this.tags = tags;
	}

	@GetMapping
	@Operation(summary = "List tags", description = "Ordered by name, ignoring case.")
	List<TagResponse> list() {
		return tags.list();
	}

	@GetMapping("/{id}")
	@Operation(summary = "Get a tag")
	@ApiResponse(responseCode = "404", description = "No such tag in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	TagResponse get(@PathVariable UUID id) {
		return tags.get(id);
	}

	@PostMapping
	@Operation(summary = "Create a tag")
	@ApiResponse(responseCode = "201", description = "Created; Location points at the new tag")
	@ApiResponse(responseCode = "409", description = "A tag with that name exists (case-insensitive)",
		content = @Content(mediaType = "application/problem+json"))
	ResponseEntity<TagResponse> create(@Valid @RequestBody TagRequest request) {
		TagResponse created = tags.create(request);
		return ResponseEntity.created(URI.create("/tags/" + created.id())).body(created);
	}

	@PutMapping("/{id}")
	@Operation(summary = "Rename a tag")
	@ApiResponse(responseCode = "404", description = "No such tag in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "Another tag has that name (case-insensitive)",
		content = @Content(mediaType = "application/problem+json"))
	TagResponse update(@PathVariable UUID id, @Valid @RequestBody TagRequest request) {
		return tags.update(id, request);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "Delete a tag", description = "Removes it from the transactions that carry it.")
	@ApiResponse(responseCode = "404", description = "No such tag in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	void delete(@PathVariable UUID id) {
		tags.delete(id);
	}

}
