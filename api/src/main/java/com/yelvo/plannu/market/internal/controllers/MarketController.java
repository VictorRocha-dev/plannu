package com.yelvo.plannu.market.internal.controllers;

import com.yelvo.plannu.market.Close;
import com.yelvo.plannu.market.History;
import com.yelvo.plannu.market.HistoryRange;
import com.yelvo.plannu.market.MarketData;
import com.yelvo.plannu.market.MarketPage;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedAsset;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.StoredQuote;
import com.yelvo.plannu.market.internal.dto.AssetListResponse;
import com.yelvo.plannu.market.internal.dto.QuoteResponse;
import com.yelvo.plannu.shared.web.ProblemException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Prices and lists of the market, for the screens that search, follow and open a paper. Port of the /api/market routes.
 */
@RestController
@RequestMapping("/market")
@Tag(name = "Market")
@ApiResponse(responseCode = "400", description = "Invalid query", content = @Content(mediaType = "application/problem+json"))
@ApiResponse(responseCode = "503", description = "The provider is not answering and nothing is stored",
	content = @Content(mediaType = "application/problem+json"))
class MarketController {

	private static final int MAX_LIMIT = 100;
	private static final Pattern SYMBOL = Pattern.compile("^[A-Z0-9]{1,15}$");
	private static final String INVALID = "Pedido inválido.";

	private final MarketData market;
	private final Clock clock;

	MarketController(MarketData market, Clock clock) {
		this.market = market;
		this.clock = clock;
	}

	@GetMapping("/search")
	@Operation(summary = "Papers of B3 and coins by code or name",
		description = "The code first, then the names that have the text; at most 20.")
	AssetListResponse search(@RequestParam("class") @Parameter(description = "STOCK, FII, ETF, BDR or CRYPTO") String assetClass,
			@RequestParam(name = "q", defaultValue = "") String text) {
		QuotedClass quoted = quotedClass(assetClass, "Tipo inválido.");
		return new AssetListResponse(market.search(quoted, text)
			.orElseThrow(() -> ProblemException.unavailable("A busca está fora do ar agora. Tente de novo em instantes.")));
	}

	@GetMapping("/list")
	@Operation(summary = "The market to scroll through, a page at a time",
		description = "Papers of a class, the most traded first, or the largest coins; the text filters it.")
	MarketPage list(@RequestParam("class") String assetClass, @RequestParam(name = "q", defaultValue = "") String text,
			@RequestParam(defaultValue = "0") int offset,
			@RequestParam(defaultValue = "40") @Parameter(description = "1 to 100") int limit) {
		QuotedClass quoted = quotedClass(assetClass, INVALID);
		if (offset < 0 || limit < 1 || limit > MAX_LIMIT) {
			throw ProblemException.invalid(INVALID);
		}
		return market.browse(quoted, text, offset, limit)
			.orElseThrow(() -> ProblemException.unavailable("A lista está fora do ar agora. Tente de novo em instantes."));
	}

	@GetMapping("/quote")
	@Operation(summary = "Last price of a paper or coin", description = "With date, also its close on that day.")
	QuoteResponse quote(@RequestParam("class") String assetClass, @RequestParam String symbol,
			@RequestParam(required = false) @Parameter(description = "A day up to today", example = "2026-03-02") String date) {
		QuotedAsset asset = new QuotedAsset(quotedClass(assetClass, INVALID), symbol(symbol));
		LocalDate today = LocalDate.now(clock);
		LocalDate day = date == null ? null : day(date, today);
		Optional<StoredQuote> quote = market.quote(asset);
		Optional<Close> close = day == null ? Optional.empty() : market.closeOn(asset, day, today);
		if (quote.isEmpty() && close.isEmpty()) {
			throw ProblemException.unavailable("O preço está fora do ar agora. Tente de novo em instantes.");
		}
		Quote data = quote.map(StoredQuote::data).orElse(null);
		return new QuoteResponse(data, quote.map(StoredQuote::stale).orElse(false), close.orElse(null));
	}

	@GetMapping("/history")
	@Operation(summary = "Prices and dividends of one paper")
	History history(@RequestParam("class") String assetClass, @RequestParam String symbol,
			@RequestParam @Parameter(description = "1d, 1w, 1m, 3m, 6m, 1y, 5y or max") String range) {
		QuotedAsset asset = new QuotedAsset(quotedClass(assetClass, INVALID), symbol(symbol));
		HistoryRange wanted = Arrays.stream(HistoryRange.values()).filter(r -> r.code().equals(range)).findFirst()
			.orElseThrow(() -> ProblemException.invalid(INVALID));
		return market.history(asset, wanted)
			.orElseThrow(() -> ProblemException.unavailable("O histórico está fora do ar agora. Tente de novo em instantes."));
	}

	private static QuotedClass quotedClass(String value, String message) {
		try {
			return QuotedClass.valueOf(value.toUpperCase(Locale.ROOT));
		}
		catch (IllegalArgumentException e) {
			throw ProblemException.invalid(message);
		}
	}

	private static String symbol(String value) {
		if (!SYMBOL.matcher(value).matches()) {
			throw ProblemException.invalid(INVALID);
		}
		return value;
	}

	private static LocalDate day(String value, LocalDate today) {
		try {
			LocalDate day = LocalDate.parse(value);
			if (day.isAfter(today)) {
				throw ProblemException.invalid(INVALID);
			}
			return day;
		}
		catch (DateTimeParseException e) {
			throw ProblemException.invalid(INVALID);
		}
	}

}
