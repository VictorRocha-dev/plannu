package com.yelvo.plannu.accounts.internal.controllers;

import com.yelvo.plannu.accounts.internal.dto.ArchiveRequest;
import com.yelvo.plannu.accounts.internal.dto.CardRequest;
import com.yelvo.plannu.accounts.internal.dto.CardResponse;
import com.yelvo.plannu.accounts.internal.services.CardService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/cards")
@Tag(name = "Cards")
@ApiResponse(responseCode = "400", description = "Invalid body; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class CardController {

	private final CardService cards;

	CardController(CardService cards) {
		this.cards = cards;
	}

	@GetMapping
	@Operation(summary = "List credit cards", description = "Active cards by position and name; archived ones last, "
		+ "only with includeArchived.")
	List<CardResponse> list(@RequestParam(defaultValue = "false") boolean includeArchived) {
		return cards.list(includeArchived);
	}

	@GetMapping("/{id}")
	@Operation(summary = "Get a credit card", description = "Archived or not.")
	@ApiResponse(responseCode = "404", description = "No such card in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	CardResponse get(@PathVariable UUID id) {
		return cards.get(id);
	}

	@PostMapping
	@Operation(summary = "Create a credit card")
	@ApiResponse(responseCode = "201", description = "Created; Location points at the new card")
	ResponseEntity<CardResponse> create(@Valid @RequestBody CardRequest request) {
		CardResponse created = cards.create(request);
		return ResponseEntity.created(URI.create("/cards/" + created.id())).body(created);
	}

	@PutMapping("/{id}")
	@Operation(summary = "Replace a credit card's data")
	@ApiResponse(responseCode = "404", description = "No such card in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	CardResponse update(@PathVariable UUID id, @Valid @RequestBody CardRequest request) {
		return cards.update(id, request);
	}

	@PatchMapping("/{id}")
	@Operation(summary = "Archive or restore a credit card")
	@ApiResponse(responseCode = "404", description = "No such card in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	CardResponse archive(@PathVariable UUID id, @Valid @RequestBody ArchiveRequest request) {
		return cards.archive(id, request.archived());
	}

}
