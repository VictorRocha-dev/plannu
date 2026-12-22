package com.yelvo.plannu.market;

import java.util.List;

/**
 * The published rates of each series, oldest first.
 */
public record Rates(List<Rate> cdi, List<Rate> selic, List<Rate> ipca, List<Rate> savings) {

	public static final Rates NONE = new Rates(List.of(), List.of(), List.of(), List.of());

	public List<Rate> of(RateSeries series) {
		return switch (series) {
			case CDI -> cdi;
			case SELIC -> selic;
			case IPCA -> ipca;
			case SAVINGS -> savings;
		};
	}

}
