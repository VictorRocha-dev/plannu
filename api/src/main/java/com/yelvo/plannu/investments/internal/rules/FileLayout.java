package com.yelvo.plannu.investments.internal.rules;

import java.util.Optional;

/**
 * The layouts of the files of the B3 "Área do Investidor" (and the plain CSV). POSITION says how much the B3 holds and
 * only serves to check the result.
 */
public enum FileLayout {
	MOVEMENT, TRADE, CSV, POSITION;

	/** The source of the rows of a file of this layout. */
	public ImportSource source() {
		return this == POSITION ? ImportSource.MOVEMENT : ImportSource.valueOf(name());
	}

	public static Optional<FileLayout> of(String name) {
		for (FileLayout layout : values()) {
			if (layout.name().equalsIgnoreCase(name)) {
				return Optional.of(layout);
			}
		}
		return Optional.empty();
	}

}
