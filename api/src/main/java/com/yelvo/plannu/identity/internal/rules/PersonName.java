package com.yelvo.plannu.identity.internal.rules;

import java.util.Optional;

/**
 * A person's name as the app stores it: the same limits the web had (80 characters, one line).
 */
public final class PersonName {

	public static final int MAX_LENGTH = 80;

	private PersonName() {
	}

	/**
	 * @return the name with every run of spaces (and line breaks) made one space, or empty when nothing is left
	 */
	public static Optional<String> normalize(String raw) {
		if (raw == null) {
			return Optional.empty();
		}
		String name = raw.replaceAll("\\s+", " ").strip();
		return name.isEmpty() ? Optional.empty() : Optional.of(name);
	}

}
