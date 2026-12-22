package com.yelvo.plannu.market;

/**
 * The periods a price history can cover.
 */
public enum HistoryRange {
	D1("1d"), W1("1w"), M1("1m"), M3("3m"), M6("6m"), Y1("1y"), Y5("5y"), MAX("max");

	private final String code;

	HistoryRange(String code) {
		this.code = code;
	}

	/** The code the web used ("1d", "6m", "max"). */
	public String code() {
		return code;
	}

	/** Ranges whose points are moments of the day, not days. */
	public boolean intraday() {
		return this == D1 || this == W1;
	}

}
