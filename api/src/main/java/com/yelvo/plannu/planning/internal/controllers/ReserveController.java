package com.yelvo.plannu.planning.internal.controllers;

import com.yelvo.plannu.planning.internal.dto.CelebrationRequest;
import com.yelvo.plannu.planning.internal.dto.MoveRequest;
import com.yelvo.plannu.planning.internal.dto.MoveResponse;
import com.yelvo.plannu.planning.internal.dto.MovementResponse;
import com.yelvo.plannu.planning.internal.dto.ReserveMonthResponse;
import com.yelvo.plannu.planning.internal.dto.ReserveRequest;
import com.yelvo.plannu.planning.internal.dto.ReserveResponse;
import com.yelvo.plannu.planning.internal.dto.ReserveWithAccountRequest;
import com.yelvo.plannu.planning.internal.dto.ReserveWithAccountResponse;
import com.yelvo.plannu.planning.internal.dto.YieldRequest;
import com.yelvo.plannu.planning.internal.services.ReserveService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/reserve")
@Tag(name = "Reserve")
@ApiResponse(responseCode = "400", description = "Invalid body or business rule; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class ReserveController {

	private final ReserveService reserve;

	ReserveController(ReserveService reserve) {
		this.reserve = reserve;
	}

	@GetMapping
	@Operation(summary = "Get the emergency reserve",
		description = "The plan, the linked accounts with their balances, what is saved and the estimated yield not "
			+ "posted yet.")
	@ApiResponse(responseCode = "404", description = "The workspace has no reserve yet",
		content = @Content(mediaType = "application/problem+json"))
	ReserveResponse get() {
		return reserve.get();
	}

	@PutMapping
	@Operation(summary = "Create the reserve or change its plan",
		description = "Linking other accounts restarts the yield estimate from today.")
	ReserveResponse save(@Valid @RequestBody ReserveRequest request) {
		return reserve.save(request);
	}

	@PostMapping("/with-account")
	@Operation(summary = "Save the reserve with an account of its own",
		description = "Opens an account outside the Saldo Geral with what is already saved, and links it next to the "
			+ "accounts of the plan. Nothing is left behind when the plan is rejected.")
	@ApiResponse(responseCode = "201", description = "Created; Location points at the reserve")
	ResponseEntity<ReserveWithAccountResponse> saveWithAccount(@Valid @RequestBody ReserveWithAccountRequest request) {
		return ResponseEntity.created(URI.create("/reserve")).body(reserve.saveWithAccount(request.reserve(), request.account()));
	}

	@DeleteMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "Delete the reserve", description = "The transactions stay as they were.")
	void delete() {
		reserve.delete();
	}

	@PostMapping("/moves")
	@Operation(summary = "Put money in the reserve or take it out",
		description = "A transfer when the other side is an account of the app, an income or an expense when it is "
			+ "not. A withdrawal cannot pass the balance of the chosen account.")
	@ApiResponse(responseCode = "201", description = "Created")
	ResponseEntity<MoveResponse> move(@Valid @RequestBody MoveRequest request) {
		return ResponseEntity.status(HttpStatus.CREATED).body(new MoveResponse(reserve.move(request)));
	}

	@PostMapping("/celebrations")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "Mark a step as celebrated", description = "The highest celebrated step never goes back.")
	void celebrate(@Valid @RequestBody CelebrationRequest request) {
		reserve.celebrate(request.cents());
	}

	@PostMapping("/yield")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "Post the yield to a reserve account",
		description = "A balance adjustment dated yesterday: the account grows and the income of the month does not. "
			+ "The next estimate starts the day after.")
	void postYield(@Valid @RequestBody YieldRequest request) {
		reserve.postYield(request);
	}

	@GetMapping("/movements")
	@Operation(summary = "Money in and out of the reserve accounts",
		description = "Newest first, with the balance after each one. Transfers between two reserve accounts are left out.")
	List<MovementResponse> movements(@RequestParam(defaultValue = "60") @Parameter(description = "1 to 500") int limit) {
		return reserve.movements(Math.max(1, Math.min(limit, 500)));
	}

	@GetMapping("/history")
	@Operation(summary = "What was saved at the end of each of the last months",
		description = "Oldest first; the current month goes until today. Empty without a reserve.")
	List<ReserveMonthResponse> history(@RequestParam(defaultValue = "12") @Parameter(description = "1 to 120") int months) {
		return reserve.history(months);
	}

}
