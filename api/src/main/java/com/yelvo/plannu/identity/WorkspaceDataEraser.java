package com.yelvo.plannu.identity;

import java.util.Collection;
import java.util.UUID;

/**
 * How a module takes its rows out of a workspace that is going away because the person deleted the account. The identity
 * module knows nobody: it calls every implementation it finds, in {@code @Order}, so no module depends on another and the
 * order is the foreign keys' (rows that point at others go first: the ledger before the accounts it uses).
 * A module that adds a table with a workspace_id must list it in {@link #tables()}; a test fails until some module does.
 */
public interface WorkspaceDataEraser {

	/**
	 * @return the tables with a workspace_id that this module owns and {@link #erase} empties
	 */
	Collection<String> tables();

	/**
	 * Deletes this module's rows of the workspace, and whatever lives outside the database for them (files). Idempotent: a
	 * run that crashed halfway is run again. Called inside a transaction scoped to that workspace, so an exception undoes the
	 * rows and the job tries again later.
	 */
	void erase(UUID workspaceId);

}
