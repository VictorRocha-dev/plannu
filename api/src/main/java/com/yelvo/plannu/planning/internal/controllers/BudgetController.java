package com.yelvo.plannu.planning.internal.controllers;

import com.yelvo.plannu.planning.internal.dto.BudgetMonthRequest;
import com.yelvo.plannu.planning.internal.dto.BudgetMonthResponse;
import com.yelvo.plannu.planning.internal.dto.BudgetPlanResponse;
import com.yelvo.plannu.planning.internal.dto.BudgetRequest;
import com.yelvo.plannu.planning.internal.dto.UsualIncomeResponse;
import com.yelvo.plannu.planning.internal.services.BudgetService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/budget")
@Tag(name = "Budget")
@ApiResponse(responseCode = "400", description = "Invalid body or business rule; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class BudgetController {

	private final BudgetService budget;

	BudgetController(BudgetService budget) {
		this.budget = budget;
	}

	@GetMapping
	@Operation(summary = "Get the plan of the budget", description = "The amount to organize in a month and its parts, in order.")
	@ApiResponse(responseCode = "404", description = "The workspace has no budget yet",
		content = @Content(mediaType = "application/problem+json"))
	BudgetPlanResponse plan() {
		return budget.plan();
	}

	@PutMapping
	@Operation(summary = "Create the budget or replace its plan",
		description = "Closed months keep the values they had; the current and the next months follow the new plan. "
			+ "Parts left out are deleted and their expenses stay, in no part.")
	BudgetPlanResponse save(@Valid @RequestBody BudgetRequest request) {
		return budget.save(request);
	}

	@DeleteMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "Delete the budget", description = "The expenses stay, in no part. Nothing happens without a budget.")
	void delete() {
		budget.delete();
	}

	@GetMapping("/months/{month}")
	@Operation(summary = "Planned against spent in a month",
		description = "Per part and in \"Livre\". Expenses count in the month of their date; bill payments, "
			+ "transfers, adjustments and moves of the reserve are not spending.")
	@ApiResponse(responseCode = "404", description = "The workspace has no budget yet",
		content = @Content(mediaType = "application/problem+json"))
	BudgetMonthResponse month(@PathVariable String month) {
		return budget.month(month);
	}

	@PutMapping("/months/{month}")
	@Operation(summary = "Set values for one month only",
		description = "A part left out of amounts keeps the amount of the plan.")
	BudgetMonthResponse saveMonth(@PathVariable String month, @Valid @RequestBody BudgetMonthRequest request) {
		return budget.saveMonth(month, request);
	}

	@DeleteMapping("/months/{month}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "Take a month back to the plan")
	void resetMonth(@PathVariable String month) {
		budget.resetMonth(month);
	}

	@GetMapping("/usual-income")
	@Operation(summary = "The usual income of the user",
		description = "Average income of a month among the last six full months that had any, in whole R$ 100.")
	@ApiResponse(responseCode = "204", description = "No history to average, or less than R$ 100")
	ResponseEntity<UsualIncomeResponse> usualIncome() {
		return budget.usualIncome().map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
	}

	@GetMapping("/last-places")
	@Operation(summary = "Place of the newest placed expense of each category",
		description = "By category id; the place is \"free\" or a part id. Used to start the next expense from it.")
	Map<UUID, String> lastPlaces() {
		return budget.lastPlaces();
	}

}
