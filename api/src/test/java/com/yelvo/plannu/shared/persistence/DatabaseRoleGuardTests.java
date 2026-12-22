package com.yelvo.plannu.shared.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.yelvo.plannu.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * The runtime role must not be able to cancel tenant isolation: a table owner or a superuser stops the server from starting.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class DatabaseRoleGuardTests {

	@Autowired
	PostgreSQLContainer postgres;

	private DatabaseRoleGuard guardFor(String user, String password) {
		return new DatabaseRoleGuard(JdbcClient.create(new DriverManagerDataSource(postgres.getJdbcUrl(), user, password)));
	}

	@Test
	void theRuntimeRoleOfTheTestsPasses() {
		assertThatCode(() -> guardFor("plannu_app", "app").run(null)).doesNotThrowAnyException();
	}

	@Test
	void theTableOwnerIsRefused() {
		assertThatThrownBy(() -> guardFor("plannu_owner", "owner").run(null))
			.isInstanceOf(IllegalStateException.class).hasMessageContaining("owns").hasMessageContaining("tenant isolation");
	}

	@Test
	void aSuperuserIsRefused() {
		assertThatThrownBy(() -> guardFor(postgres.getUsername(), postgres.getPassword()).run(null))
			.isInstanceOf(IllegalStateException.class).hasMessageContaining("superuser").hasMessageContaining("BYPASSRLS");
	}

	@Test
	void theCheckSaysWhatIsWrong() {
		assertThat(DatabaseRoleGuard.problems(JdbcClient.create(new DriverManagerDataSource(postgres.getJdbcUrl(), "plannu_owner", "owner"))))
			.hasSize(1).first().asString().startsWith("it owns");
	}

}
