package com.yelvo.plannu;

import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModules;

/**
 * Fails when a module reaches into another module's internals or when modules depend on each other in a cycle.
 */
class ModularityTests {

	private final ApplicationModules modules = ApplicationModules.of(PlannuApiApplication.class);

	@Test
	void modulesRespectTheirBoundaries() {
		modules.verify();
	}

}
