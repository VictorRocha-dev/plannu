package com.yelvo.plannu.investments.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(description = "The accounts that hold investments and what is invested in them. Empty (no accounts, no holdings) "
	+ "until there is an account or an investment.")
public record PortfolioResponse(List<InvestmentAccountResponse> accounts,
		@Schema(description = "Open ones by value, then the closed ones.") List<HoldingResponse> holdings, long valueCents,
		long costCents, long resultCents, long dividendsCents,
		@Schema(description = "Received in the last 12 months.") long dividends12mCents,
		@Schema(description = "Null when no holding has a daily price.", nullable = true) Long dayCents) {
}
