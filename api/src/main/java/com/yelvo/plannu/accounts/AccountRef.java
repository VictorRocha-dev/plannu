package com.yelvo.plannu.accounts;

import java.util.UUID;

/**
 * An account as other modules see it (no balance: ask {@link AccountActivity} for that).
 */
public record AccountRef(UUID id, String name, String institution, String color, boolean includeInTotal,
		boolean archived, int position) {
}
