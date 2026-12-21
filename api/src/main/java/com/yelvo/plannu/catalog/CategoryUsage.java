package com.yelvo.plannu.catalog;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * What the catalog module needs to know about the transactions that use a category. The ledger module implements
 * it (see AccountActivity for why it points this way).
 */
public interface CategoryUsage {

	/** How many transactions use each category; categories without any are absent from the map. */
	Map<UUID, Long> counts(Collection<UUID> categoryIds);

	/** Moves the transactions of a category to another one, or leaves them without category when {@code to} is null. */
	void reassign(UUID from, UUID to);

}
