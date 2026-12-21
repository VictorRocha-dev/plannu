package com.yelvo.plannu.preferences.internal.controllers;

import com.yelvo.plannu.preferences.internal.dto.PreferencesRequest;
import com.yelvo.plannu.preferences.internal.dto.PreferencesResponse;
import com.yelvo.plannu.preferences.internal.services.PreferencesService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/preferences")
@Tag(name = "Preferences")
@ApiResponse(responseCode = "400", description = "Invalid body; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class PreferencesController {

	private final PreferencesService preferences;

	PreferencesController(PreferencesService preferences) {
		this.preferences = preferences;
	}

	@GetMapping
	@Operation(summary = "Get the display preferences", description = "Newest first and no daily balance until saved.")
	PreferencesResponse get() {
		return preferences.get();
	}

	@PutMapping
	@Operation(summary = "Save the display preferences")
	PreferencesResponse save(@Valid @RequestBody PreferencesRequest request) {
		return preferences.save(request);
	}

}
