package com.yelvo.plannu.preferences.internal.services;

import com.yelvo.plannu.identity.TableWorkspaceEraser;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Takes the preferences out of a workspace that is going away. Runs in the order of the foreign keys: see WorkspaceDataEraser.
 */
@Component
@Order(50)
class PreferencesDataEraser extends TableWorkspaceEraser {

	PreferencesDataEraser(JdbcClient jdbc) {
		super(jdbc, "preferences");
	}

}
