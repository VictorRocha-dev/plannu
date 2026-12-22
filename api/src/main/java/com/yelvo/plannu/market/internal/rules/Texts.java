package com.yelvo.plannu.market.internal.rules;

import java.text.Normalizer;
import java.util.Locale;

/**
 * Text comparison helpers of the market search.
 */
public final class Texts {

	private Texts() {
	}

	/** Lowercase text without accents, for searching. */
	public static String normalize(String value) {
		return Normalizer.normalize(value, Normalizer.Form.NFD).replaceAll("[\\u0300-\\u036f]", "").toLowerCase(Locale.ROOT);
	}

}
