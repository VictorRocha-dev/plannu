package com.yelvo.plannu;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * A throwaway Postgres with the production role split: Flyway connects as plannu_owner, the app as plannu_app.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

	/** Attachments written by the tests; one directory per test run, under the build output. */
	static final Path FILES = filesDirectory();

	private static Path filesDirectory() {
		try {
			Path target = Path.of("target");
			Files.createDirectories(target);
			return Files.createTempDirectory(target, "files-").toAbsolutePath();
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	@Bean
	public PostgreSQLContainer postgresContainer() {
		return new PostgreSQLContainer(DockerImageName.parse("postgres:18-alpine"))
			.withInitScript("db/test-init.sql");
	}

	@Bean
	DynamicPropertyRegistrar databaseProperties(PostgreSQLContainer postgres) {
		return registry -> {
			registry.add("spring.datasource.url", postgres::getJdbcUrl);
			registry.add("spring.datasource.username", () -> "plannu_app");
			registry.add("spring.datasource.password", () -> "app");
			registry.add("spring.flyway.url", postgres::getJdbcUrl);
			registry.add("spring.flyway.user", () -> "plannu_owner");
			registry.add("spring.flyway.password", () -> "owner");
			registry.add("plannu.files.dir", () -> FILES.toString());
			registry.add("spring.flyway.locations", () -> "classpath:db/migration,classpath:db/test-migration");
		};
	}

}
