package com.yelvo.plannu.market.internal.dto;

import com.yelvo.plannu.market.Close;
import com.yelvo.plannu.market.Quote;
import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "The last price of a paper or coin and, when a date was asked, its close on that day.")
public record QuoteResponse(@Schema(nullable = true) Quote quote,
		@Schema(description = "The price is older than it should be: the provider did not answer a newer one.") boolean stale,
		@Schema(nullable = true) Close close) {
}
