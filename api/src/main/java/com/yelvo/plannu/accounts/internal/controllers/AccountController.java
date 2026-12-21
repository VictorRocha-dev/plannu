package com.yelvo.plannu.accounts.internal.controllers;

import com.yelvo.plannu.accounts.internal.dto.AccountPatchRequest;
import com.yelvo.plannu.accounts.internal.dto.AccountRequest;
import com.yelvo.plannu.accounts.internal.dto.AccountResponse;
import com.yelvo.plannu.accounts.internal.services.AccountService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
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
@RequestMapping("/accounts")
@Tag(name = "Accounts")
@ApiResponse(responseCode = "400", description = "Invalid body; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class AccountController {

	private final AccountService accounts;

	AccountController(AccountService accounts) {
		this.accounts = accounts;
	}

	@GetMapping
	@Operation(summary = "List accounts", description = "Active accounts by position and name; archived ones last, "
		+ "only with includeArchived.")
	List<AccountResponse> list(@RequestParam(defaultValue = "false") boolean includeArchived,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
			@Parameter(description = "Forecast counts pending transactions up to this date. Defaults to the end of the current month.")
			LocalDate until) {
		return accounts.list(includeArchived, until);
	}

	@GetMapping("/{id}")
	@Operation(summary = "Get an account", description = "Archived or not.")
	@ApiResponse(responseCode = "404", description = "No such account in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	AccountResponse get(@PathVariable UUID id,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
			@Parameter(description = "Forecast counts pending transactions up to this date. Defaults to the end of the current month.")
			LocalDate until) {
		return accounts.get(id, until);
	}

	@PostMapping
	@Operation(summary = "Create an account")
	@ApiResponse(responseCode = "201", description = "Created; Location points at the new account")
	ResponseEntity<AccountResponse> create(@Valid @RequestBody AccountRequest request) {
		AccountResponse created = accounts.create(request);
		return ResponseEntity.created(URI.create("/accounts/" + created.id())).body(created);
	}

	@PutMapping("/{id}")
	@Operation(summary = "Replace an account's data", description = "Name, institution, kind, color and inclusion "
		+ "in the total. Archiving and the opening balance are not touched.")
	@ApiResponse(responseCode = "404", description = "No such account in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	AccountResponse update(@PathVariable UUID id, @Valid @RequestBody AccountRequest request) {
		return accounts.update(id, request);
	}

	@PatchMapping("/{id}")
	@Operation(summary = "Archive or restore an account, or change whether it counts in the total")
	@ApiResponse(responseCode = "404", description = "No such account in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	AccountResponse patch(@PathVariable UUID id, @RequestBody AccountPatchRequest request) {
		return accounts.patch(id, request);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "Delete an account", description = "Cards it paid are left without a payment account.")
	@ApiResponse(responseCode = "404", description = "No such account in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "The account has transactions: archive it instead",
		content = @Content(mediaType = "application/problem+json"))
	void delete(@PathVariable UUID id) {
		accounts.delete(id);
	}

}
