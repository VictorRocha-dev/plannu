package com.yelvo.plannu.identity.internal.account;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.TestcontainersConfiguration;
import com.yelvo.plannu.identity.WorkspaceDataEraser;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Fails when a table with a workspace_id is not emptied by any module when an account is deleted: whoever adds a table has to
 * give it to the module that owns it (its WorkspaceDataEraser), in the order of the foreign keys. The twin of ExportTablesTests.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ErasureCoverageTests {

	@Autowired
	private JdbcClient jdbc;
	@Autowired
	private List<WorkspaceDataEraser> erasers;

	private List<String> tenantTables() {
		return jdbc.sql("SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'workspace_id' ORDER BY 1")
			.query(String.class).list();
	}

	@Test
	void everyTableOfTheWorkspaceIsEmptiedByAModuleOrHandledByIdentity() {
		Set<String> decided = new HashSet<>();
		// Who is in a workspace is identity's own, handled by the last step (the last owner rule), not a module's data.
		decided.add("workspace_members");
		// Created by the identity tests to probe tenancy; it exists only in the test schema.
		decided.add("probe_note");
		erasers.forEach(eraser -> decided.addAll(eraser.tables()));

		assertThat(tenantTables()).isNotEmpty().isSubsetOf(decided);
	}

	@Test
	void everyTableAModuleClaimsIsReallyOfTheWorkspaceAndClaimedOnce() {
		List<String> claimed = erasers.stream().flatMap(eraser -> eraser.tables().stream()).toList();

		assertThat(tenantTables()).containsAll(claimed);
		assertThat(claimed).doesNotHaveDuplicates();
	}

	@Test
	void everyModuleThatKeepsPersonalDataHasAnEraser() {
		// The modules that own tables of the workspace: if one is removed from the list the person's data would survive.
		assertThat(erasers.stream().flatMap(eraser -> eraser.tables().stream()).toList())
			.contains("transactions", "attachments", "accounts", "cards", "categories", "tags", "budgets", "reserves", "appointments",
				"preferences", "investments", "watchlist", "subscriptions");
	}

}
