package com.yelvo.plannu.market;

/**
 * A quote as kept: {@code stale} when it is older than it should be (the provider did not answer a newer one).
 */
public record StoredQuote(Quote data, boolean stale) {
}
