package com.yelvo.plannu;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchRule;
import java.util.List;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Layer rules inside each module's internal package (see the ADR "pastas da API"). Java cannot hide a public class
 * from another package of the same module, so these tests are what stops a controller from reaching a repository.
 * Test classes are not analysed: tests may arrange data through repositories.
 */
class ArchitectureTests {

	private static final List<String> MODULES = List.of("identity", "catalog", "accounts", "ledger", "planning", "agenda", "preferences", "reports", "market", "investments", "billing", "admin", "mcp");

	private static JavaClasses classes;

	@BeforeAll
	static void importClasses() {
		classes = new ClassFileImporter()
			.withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
			.importPackages("com.yelvo.plannu");
	}

	@Test
	void controllersDoNotDependOnRepositoriesNorEntities() {
		ArchRule rule = noClasses().that().resideInAPackage("..internal.controllers..")
			.should().dependOnClassesThat().resideInAnyPackage("..internal.repositories..", "..internal.entities..")
			.as("Controllers must not depend on repositories or entities")
			.because("controllers talk to services and dto only: put the query or the mapping in a service");
		rule.check(classes);
	}

	@Test
	void repositoriesAreOnlyUsedByServices() {
		ArchRule rule = classes().that().resideInAPackage("..internal.repositories..")
			.should().onlyHaveDependentClassesThat().resideInAnyPackage("..internal.repositories..", "..internal.services..")
			.as("Repositories must only be accessed from services")
			.because("data access is a service concern: a controller or a dto must not query the database");
		rule.check(classes);
	}

	@Test
	void entitiesAreNotUsedByControllers() {
		ArchRule rule = noClasses().that().resideInAPackage("..internal.controllers..")
			.should().dependOnClassesThat().resideInAPackage("..internal.entities..")
			.as("Controllers must not use entities")
			.because("the HTTP contract is the dto; an entity must never be returned or accepted by a controller");
		rule.check(classes);
	}

	@Test
	void mcpToolsTalkToServicesOnly() {
		ArchRule rule = noClasses().that().resideInAPackage("..internal.mcp..")
			.should().dependOnClassesThat().resideInAnyPackage("..internal.repositories..", "..internal.entities..")
			.as("MCP tools must not depend on repositories or entities")
			.because("a tool is another door to the same services as the controllers: same rules, same checks, same messages");
		rule.check(classes);
	}

	@Test
	void nothingOutsideAModuleAccessesItsInternalPackage() {
		for (String module : MODULES) {
			String base = "com.yelvo.plannu." + module;
			ArchRule rule = noClasses().that().resideOutsideOfPackage(base + "..")
				.should().dependOnClassesThat().resideInAPackage(base + ".internal..")
				.as("Classes outside module '" + module + "' must not access its internal package")
				.because("only the module root package is its public API");
			rule.check(classes);
		}
	}

}
