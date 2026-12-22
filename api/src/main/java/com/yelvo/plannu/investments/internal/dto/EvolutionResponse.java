package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.investments.internal.rules.SeriesPoint;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(description = "What the portfolio was worth over a range.")
public record EvolutionResponse(List<SeriesPoint> points,
		@Schema(description = "What the investments earned in the range; money put in or taken out is left out.") long changeCents,
		@Schema(nullable = true) Double changeRatio,
		@Schema(description = "Some quoted investment had no history: it counts by its cost.") boolean partial,
		@Schema(description = "First day of the line: later than the start of the range when the portfolio is younger than it.",
			nullable = true) String since,
		@Schema(description = "For each point, what the investments had earned since the first one, as a fraction.")
		List<Double> returns, Benchmarks benchmarks) {

	@Schema(description = "For each point, what R$ 1 at the first point would have become minus 1. Null when unknown.")
	public record Benchmarks(List<Double> cdi, List<Double> ibovespa) {
	}

}
