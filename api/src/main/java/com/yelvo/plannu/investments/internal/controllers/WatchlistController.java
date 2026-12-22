package com.yelvo.plannu.investments.internal.controllers;

import com.yelvo.plannu.investments.internal.dto.CreatedResponse;
import com.yelvo.plannu.investments.internal.dto.FavoriteRequest;
import com.yelvo.plannu.investments.internal.dto.FolderIdsRequest;
import com.yelvo.plannu.investments.internal.dto.FolderRequest;
import com.yelvo.plannu.investments.internal.dto.WatchlistResponse;
import com.yelvo.plannu.investments.internal.services.WatchlistService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/watchlist")
@Tag(name = "Watchlist")
@ApiResponse(responseCode = "400", description = "Invalid body or business rule; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class WatchlistController {

	private final WatchlistService watchlist;

	WatchlistController(WatchlistService watchlist) {
		this.watchlist = watchlist;
	}

	@GetMapping
	@Operation(summary = "Read the favorites and their folders",
		description = "Newest first. With `refresh` it asks the market for prices that are missing or old.")
	WatchlistResponse read(@RequestParam(defaultValue = "false") boolean refresh) {
		return watchlist.read(refresh);
	}

	@PostMapping
	@Operation(summary = "Follow a paper or coin", description = "Following one already followed answers the existing favorite.")
	@ApiResponse(responseCode = "201", description = "Created or already there; the id is the favorite")
	ResponseEntity<CreatedResponse> add(@Valid @RequestBody FavoriteRequest request) {
		UUID id = watchlist.add(request.assetClass(), request.symbol(), request.name());
		return ResponseEntity.created(URI.create("/watchlist")).body(new CreatedResponse(id));
	}

	@DeleteMapping("/{id}")
	@Operation(summary = "Stop following")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void remove(@PathVariable UUID id) {
		watchlist.remove(id);
	}

	@PutMapping("/{id}/folders")
	@Operation(summary = "Choose the folders of a favorite", description = "Replaces the list.")
	@ApiResponse(responseCode = "404", description = "No such favorite in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void setFolders(@PathVariable UUID id, @Valid @RequestBody FolderIdsRequest request) {
		watchlist.setFolders(id, request.folderIds());
	}

	@PostMapping("/folders")
	@Operation(summary = "Create a folder")
	@ApiResponse(responseCode = "201", description = "Created")
	@ApiResponse(responseCode = "409", description = "A folder has that name already",
		content = @Content(mediaType = "application/problem+json"))
	ResponseEntity<CreatedResponse> createFolder(@Valid @RequestBody FolderRequest request) {
		UUID id = watchlist.createFolder(request.name());
		return ResponseEntity.created(URI.create("/watchlist")).body(new CreatedResponse(id));
	}

	@PatchMapping("/folders/{id}")
	@Operation(summary = "Rename a folder")
	@ApiResponse(responseCode = "404", description = "No such folder in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "A folder has that name already",
		content = @Content(mediaType = "application/problem+json"))
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void renameFolder(@PathVariable UUID id, @Valid @RequestBody FolderRequest request) {
		watchlist.renameFolder(id, request.name());
	}

	@DeleteMapping("/folders/{id}")
	@Operation(summary = "Delete a folder", description = "The favorites stay; only the folder goes.")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void deleteFolder(@PathVariable UUID id) {
		watchlist.deleteFolder(id);
	}

}
