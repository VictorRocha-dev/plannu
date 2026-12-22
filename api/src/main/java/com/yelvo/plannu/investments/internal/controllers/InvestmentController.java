package com.yelvo.plannu.investments.internal.controllers;

import com.yelvo.plannu.investments.internal.dto.CreatedResponse;
import com.yelvo.plannu.investments.internal.dto.EvolutionResponse;
import com.yelvo.plannu.investments.internal.dto.InvestmentAccountResponse;
import com.yelvo.plannu.investments.internal.dto.InvestmentAccountsRequest;
import com.yelvo.plannu.investments.internal.dto.InvestmentEditRequest;
import com.yelvo.plannu.investments.internal.dto.InvestmentMoveRequest;
import com.yelvo.plannu.investments.internal.dto.InvestmentRequest;
import com.yelvo.plannu.investments.internal.dto.NewInvestmentAccountRequest;
import com.yelvo.plannu.investments.internal.dto.PortfolioResponse;
import com.yelvo.plannu.investments.internal.dto.TermsRequest;
import com.yelvo.plannu.investments.internal.rules.FixedTerms;
import com.yelvo.plannu.investments.internal.services.EvolutionService;
import com.yelvo.plannu.investments.internal.services.InvestmentAccountService;
import com.yelvo.plannu.investments.internal.services.InvestmentInput;
import com.yelvo.plannu.investments.internal.services.InvestmentService;
import com.yelvo.plannu.investments.internal.services.MoveInput;
import com.yelvo.plannu.investments.internal.services.PortfolioService;
import com.yelvo.plannu.market.HistoryRange;
import com.yelvo.plannu.shared.web.ProblemException;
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
@RequestMapping("/investments")
@Tag(name = "Investments")
@ApiResponse(responseCode = "400", description = "Invalid body or business rule; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class InvestmentController {

	private final InvestmentService investments;
	private final InvestmentAccountService accounts;
	private final PortfolioService portfolio;
	private final EvolutionService evolution;

	InvestmentController(InvestmentService investments, InvestmentAccountService accounts, PortfolioService portfolio,
			EvolutionService evolution) {
		this.investments = investments;
		this.accounts = accounts;
		this.portfolio = portfolio;
		this.evolution = evolution;
	}

	// ---- reads

	@GetMapping
	@Operation(summary = "Read the portfolio",
		description = "The accounts that hold investments and every investment with what it is worth today, from the "
			+ "prices stored. With `refresh` it first asks the market for prices that are missing or old; a market "
			+ "that does not answer never fails the read: prices come back marked OLD or NONE.")
	PortfolioResponse portfolio(@RequestParam(defaultValue = "false") boolean refresh) {
		if (refresh) {
			portfolio.refreshMarket();
		}
		return portfolio.read();
	}

	@GetMapping("/evolution")
	@Operation(summary = "What the portfolio was worth over a range",
		description = "Points over time with the earnings, and the CDI and the Ibovespa to compare with. Answers 204 "
			+ "while nothing is invested.")
	@ApiResponse(responseCode = "200", description = "The evolution of the portfolio")
	@ApiResponse(responseCode = "204", description = "Nothing invested yet")
	ResponseEntity<EvolutionResponse> evolution(
			@RequestParam(defaultValue = "1y") @Parameter(description = "1d, 1w, 1m, 3m, 6m, 1y, 5y or max") String range) {
		EvolutionResponse body = evolution.read(range(range));
		return body == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(body);
	}

	private static HistoryRange range(String code) {
		for (HistoryRange candidate : HistoryRange.values()) {
			if (candidate.code().equalsIgnoreCase(code)) {
				return candidate;
			}
		}
		throw ProblemException.invalid("range", "Pedido inválido.");
	}

	// ---- accounts

	@PutMapping("/accounts")
	@Operation(summary = "Choose the accounts that hold investments",
		description = "Replaces the list. An account of the reserve cannot be chosen, and one that holds investments "
			+ "cannot be left out.")
	List<InvestmentAccountResponse> saveAccounts(@Valid @RequestBody InvestmentAccountsRequest request) {
		return accounts.save(request.accountIds());
	}

	@PostMapping("/accounts")
	@Operation(summary = "Open an account for investments",
		description = "Out of the Saldo Geral, at the end of the list, with no opening balance.")
	@ApiResponse(responseCode = "201", description = "Created")
	ResponseEntity<InvestmentAccountResponse> createAccount(@Valid @RequestBody NewInvestmentAccountRequest request) {
		InvestmentAccountResponse created = accounts.create(request.name(), request.institution(), request.color());
		return ResponseEntity.created(URI.create("/accounts/" + created.id())).body(created);
	}

	// ---- investments and moves

	@PostMapping
	@Operation(summary = "Add an investment with its first buy",
		description = "A paper already held in the same account gets one more buy instead of a second line. The money "
			+ "of the buy is posted as a transfer (or as an adjustment when it was invested before Plannu).")
	@ApiResponse(responseCode = "201", description = "Created; the id is the investment")
	ResponseEntity<CreatedResponse> create(@Valid @RequestBody InvestmentRequest request) {
		InvestmentService.Created created = investments.create(new InvestmentInput(request.accountId(), request.assetClass(),
			request.name(), request.symbol(), request.product(), terms(request.terms())), move(request.first()));
		return ResponseEntity.created(URI.create("/investments/" + created.investmentId())).body(new CreatedResponse(created.investmentId()));
	}

	@PatchMapping("/{id}")
	@Operation(summary = "Change the name, the kind or the yield of an investment")
	@ApiResponse(responseCode = "404", description = "No such investment in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void update(@PathVariable UUID id, @Valid @RequestBody InvestmentEditRequest request) {
		investments.update(id, request.name(), request.product(), terms(request.terms()));
	}

	@DeleteMapping("/{id}")
	@Operation(summary = "Delete an investment",
		description = "With its moves and the transactions they made, so the accounts go back to what they were.")
	@ApiResponse(responseCode = "404", description = "No such investment in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@PathVariable UUID id) {
		investments.delete(id);
	}

	@PostMapping("/{id}/moves")
	@Operation(summary = "Register a buy, a sell, a provento or the value of an investment")
	@ApiResponse(responseCode = "201", description = "Created; the id is the move")
	@ApiResponse(responseCode = "404", description = "No such investment in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	ResponseEntity<CreatedResponse> addMove(@PathVariable UUID id, @Valid @RequestBody InvestmentMoveRequest request) {
		UUID moveId = investments.addMove(id, move(request));
		return ResponseEntity.created(URI.create("/investments")).body(new CreatedResponse(moveId));
	}

	@DeleteMapping("/moves/{moveId}")
	@Operation(summary = "Undo a move and its transactions",
		description = "The only buy goes just with the investment; a trade only after the sells that came later.")
	@ApiResponse(responseCode = "404", description = "No such move in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "409", description = "The move cannot be undone alone",
		content = @Content(mediaType = "application/problem+json"))
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void deleteMove(@PathVariable UUID moveId) {
		investments.deleteMove(moveId);
	}

	private static MoveInput move(InvestmentMoveRequest in) {
		return new MoveInput(in.kind(), in.date(), in.quantity(), in.amountCents(), Boolean.TRUE.equals(in.closes()), in.side());
	}

	private static FixedTerms terms(TermsRequest in) {
		return in == null ? null : new FixedTerms(in.index(), in.rate(), in.maturity());
	}

}
