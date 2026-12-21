package com.yelvo.plannu.reports.internal.repositories;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.TestcontainersConfiguration;
import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/**
 * Fails when a table with a workspace_id is neither in "Exportar meus dados" nor left out on purpose: whoever adds a
 * table has to decide whether it is the person's data.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ExportTablesTests {

	@Autowired
	private ExportRepository exports;

	@Test
	void everyTableOfTheWorkspaceIsExportedOrLeftOutOnPurpose() {
		Set<String> decided = new HashSet<>(ExportTable.LEFT_OUT);
		// Created by the identity tests to probe tenancy; it exists only in the test schema.
		decided.add("probe_note");
		ExportTable.ALL.forEach(table -> decided.add(table.name()));
		assertThat(exports.tenantTables()).isNotEmpty().isSubsetOf(decided);
	}

	@Test
	void everyExportedTableBelongsToTheWorkspace() {
		assertThat(exports.tenantTables()).containsAll(ExportTable.ALL.stream().map(ExportTable::name).toList());
	}

}
