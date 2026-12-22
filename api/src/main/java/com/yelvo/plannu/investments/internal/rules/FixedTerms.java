package com.yelvo.plannu.investments.internal.rules;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;

/**
 * What a fixed income investment yields.
 *
 * @param rate share of the CDI or Selic (1 = 100%); rate a year for PREFIXED; rate a year above the IPCA for IPCA;
 *             unused for SAVINGS
 * @param maturity it stops yielding on this day; null = no end
 */
public record FixedTerms(IndexKind index, double rate, @Schema(nullable = true) LocalDate maturity) {

	/** Terms guessed from the name of a product, and what the person should check afterwards. */
	record TreasuryGuess(FixedTerms terms, String note) {
	}

}
