package com.yelvo.plannu.catalog;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * Resolves the tags of a transaction for other modules.
 */
public interface TagLookup {

	/**
	 * The given tag ids (each must exist in the workspace) plus the typed names: a name that matches an existing
	 * tag (ignoring case) reuses it, any other creates a new tag. Blank names are ignored; duplicates are kept out.
	 *
	 * @throws com.yelvo.plannu.shared.web.ProblemException (400) when an id does not exist
	 */
	List<UUID> resolve(Collection<UUID> ids, Collection<String> names);

}
