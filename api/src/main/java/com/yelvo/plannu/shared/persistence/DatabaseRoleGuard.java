package com.yelvo.plannu.shared.persistence;

import java.util.ArrayList;
import java.util.List;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Refuses to start when the database user of the application could silently cancel tenant isolation: Row Level Security does
 * not apply to a superuser, to a role with BYPASSRLS, or to the owner of a table (the policies are FORCEd, but a table owner can
 * also turn that off). The runtime role must be a plain one, and Flyway must connect as a different one.
 */
@Component
public class DatabaseRoleGuard implements ApplicationRunner {

	private final JdbcClient jdbc;

	DatabaseRoleGuard(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	@Override
	public void run(ApplicationArguments args) {
		List<String> problems = problems(jdbc);
		if (!problems.isEmpty()) {
			throw new IllegalStateException("The database user of the application would bypass tenant isolation ("
					+ String.join("; ", problems) + "). Connect with a role that is not a superuser, has no BYPASSRLS and owns no "
					+ "table; Flyway uses the owner role (DB_MIGRATION_USER).");
		}
	}

	/** What is wrong with the role this connection runs as; empty when it is safe. */
	static List<String> problems(JdbcClient jdbc) {
		List<String> problems = new ArrayList<>();
		jdbc.sql("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user").query((rs, row) -> {
			if (rs.getBoolean("rolsuper")) {
				problems.add("it is a superuser");
			}
			if (rs.getBoolean("rolbypassrls")) {
				problems.add("it has BYPASSRLS");
			}
			return null;
		}).list();
		long owned = jdbc.sql("SELECT count(*) FROM pg_tables WHERE tableowner = current_user AND schemaname NOT IN ('pg_catalog', 'information_schema')")
			.query(Long.class).single();
		if (owned > 0) {
			problems.add("it owns " + owned + " table(s)");
		}
		return problems;
	}

}
