package com.yelvo.plannu.identity.internal;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Superuser access to the test database, only to arrange and inspect data (it bypasses Row Level Security).
 */
final class IdentityTestSupport {

	private IdentityTestSupport() {
	}

	static Connection superuser(PostgreSQLContainer postgres) throws SQLException {
		return DriverManager.getConnection(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
	}

	static long count(PostgreSQLContainer postgres, String sql) throws SQLException {
		try (Connection c = superuser(postgres); var rs = c.createStatement().executeQuery(sql)) {
			rs.next();
			return rs.getLong(1);
		}
	}

	static void execute(PostgreSQLContainer postgres, String sql) throws SQLException {
		try (Connection c = superuser(postgres)) {
			c.createStatement().execute(sql);
		}
	}

}
