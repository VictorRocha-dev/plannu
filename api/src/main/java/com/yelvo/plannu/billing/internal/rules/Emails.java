package com.yelvo.plannu.billing.internal.rules;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * The key of a courtesy: the e-mail as the identity provider gives it, trimmed and in lower case. Nothing smarter: Gmail dots
 * and plus tags are different addresses here, so a grant to a@x.com is never used by a.b@x.com or a+1@x.com.
 */
public final class Emails {

	private static final Pattern SHAPE = Pattern.compile("[^\\s@]+@[^\\s@]+\\.[^\\s@]+");

	private Emails() {
	}

	/** The normalised e-mail, or null when it is blank. */
	public static String normalize(String email) {
		if (email == null || email.isBlank()) {
			return null;
		}
		return email.strip().toLowerCase(Locale.ROOT);
	}

	/** Whether an already normalised e-mail looks like one and fits the column. */
	public static boolean isValid(String normalized) {
		return normalized != null && normalized.length() <= 254 && SHAPE.matcher(normalized).matches();
	}

}
