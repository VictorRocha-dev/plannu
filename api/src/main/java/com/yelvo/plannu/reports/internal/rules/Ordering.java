package com.yelvo.plannu.reports.internal.rules;

import java.text.Collator;
import java.util.Comparator;
import java.util.Locale;
import java.util.function.Function;
import java.util.function.ToLongFunction;

/**
 * The orders of the reports: biggest first, ties by name in the order of Brazilian Portuguese (the web's
 * {@code localeCompare(..., "pt-BR")}).
 */
public final class Ordering {

	private Ordering() {
	}

	/** Compares two texts as the web does: accents and case matter last. */
	public static Comparator<String> text() {
		Collator collator = Collator.getInstance(Locale.forLanguageTag("pt-BR"));
		return collator::compare;
	}

	/** Biggest total first, then name. */
	public static <T> Comparator<T> byTotal(ToLongFunction<T> total, Function<T, String> name) {
		Comparator<String> text = text();
		return (a, b) -> {
			int c = Long.compare(total.applyAsLong(b), total.applyAsLong(a));
			return c != 0 ? c : text.compare(name.apply(a), name.apply(b));
		};
	}

}
