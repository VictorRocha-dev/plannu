package com.yelvo.plannu.market.internal.providers;

/**
 * A provider did not answer, or answered something that is not what it promises.
 */
public class MarketUnavailableException extends RuntimeException {

	public MarketUnavailableException(String message) {
		super(message);
	}

	public MarketUnavailableException(String message, Throwable cause) {
		super(message, cause);
	}

}
