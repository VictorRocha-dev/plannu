package com.yelvo.plannu.identity;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The usual {@link WorkspaceDataEraser}: it empties its tables of the workspace with one DELETE each, in the order given (rows
 * that point at others first). A module with something more to remove, such as files, extends it and adds that to {@link #erase}.
 * Row Level Security already limits every statement to the workspace of the transaction; the WHERE says it again.
 */
public abstract class TableWorkspaceEraser implements WorkspaceDataEraser {

	private static final Pattern TABLE = Pattern.compile("[a-z][a-z0-9_]*");

	protected final JdbcClient jdbc;
	private final List<String> tables;

	/**
	 * @param tables table names in the order they are emptied; code constants, never input (checked all the same, they are
	 *        put into SQL)
	 */
	protected TableWorkspaceEraser(JdbcClient jdbc, String... tables) {
		this.jdbc = jdbc;
		this.tables = List.of(tables);
		for (String table : tables) {
			if (!TABLE.matcher(table).matches()) {
				throw new IllegalArgumentException("Not a table name: " + table);
			}
		}
	}

	@Override
	public Collection<String> tables() {
		return tables;
	}

	@Override
	public void erase(UUID workspaceId) {
		for (String table : tables) {
			jdbc.sql("DELETE FROM " + table + " WHERE workspace_id = :workspace").param("workspace", workspaceId).update();
		}
	}

}
