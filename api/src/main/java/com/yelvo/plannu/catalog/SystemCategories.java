package com.yelvo.plannu.catalog;

import java.util.UUID;

/**
 * Looks up the system categories of the current workspace, creating them the first time they are needed.
 * What transfers, invoice payments and balance adjustments (transactions module) are filed under.
 */
public interface SystemCategories {

	/**
	 * @return the id of the category in the current workspace
	 * @throws IllegalStateException when called outside an authenticated request
	 */
	UUID idOf(SystemCategory category);

}
