package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.investments.internal.rules.AssetClass;
import com.yelvo.plannu.investments.internal.rules.FixedProduct;
import com.yelvo.plannu.investments.internal.rules.FixedTerms;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Schema(description = "An investment with what it is worth today.")
public record HoldingResponse(UUID id, @Schema(nullable = true) UUID accountId, @Schema(nullable = true) String accountName,
		AssetClass assetClass, String name, @Schema(nullable = true) String symbol, @Schema(nullable = true) FixedProduct product,
		@Schema(nullable = true) FixedTerms terms, double quantity,
		@Schema(description = "In reais, per share or coin; null for the classes followed by value.", nullable = true) Double averagePrice,
		@Schema(nullable = true) Double price,
		@Schema(description = "Close of the day before, in reais.", nullable = true) Double previousPrice, PriceState priceState,
		@Schema(description = "ISO date and time of the price.", nullable = true) String priceAt, long costCents, long valueCents,
		@Schema(description = "value - cost, before taxes.") long resultCents,
		@Schema(description = "Since the day before; null when the class has no daily price.", nullable = true) Long dayCents,
		@Schema(description = "Change of the price since the day before, as a fraction.", nullable = true) Double dayRatio,
		@Schema(description = "Kind of business, from the market list; null when unknown.", nullable = true) String sector,
		long realizedCents, long dividendsCents, boolean closed,
		@Schema(description = "Day of the last value informed by hand.", nullable = true) LocalDate valuedOn,
		@Schema(description = "Newest first.") List<InvestmentMoveResponse> moves) {
}
