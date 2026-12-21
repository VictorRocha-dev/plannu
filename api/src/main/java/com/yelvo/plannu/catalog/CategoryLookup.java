package com.yelvo.plannu.catalog;

import java.util.Collection;
import java.util.Set;
import java.util.UUID;

/**
 * Looks up categories of the current workspace for other modules.
 */
public interface CategoryLookup {

	boolean exists(UUID id);

	/** The given categories plus their subcategories (the ones that exist in the workspace). */
	Set<UUID> withSubcategories(Collection<UUID> ids);

}
