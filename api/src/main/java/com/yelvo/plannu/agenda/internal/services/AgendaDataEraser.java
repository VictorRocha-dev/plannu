package com.yelvo.plannu.agenda.internal.services;

import com.yelvo.plannu.identity.TableWorkspaceEraser;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Takes the appointments out of a workspace that is going away. Runs in the order of the foreign keys: see WorkspaceDataEraser.
 */
@Component
@Order(40)
class AgendaDataEraser extends TableWorkspaceEraser {

	AgendaDataEraser(JdbcClient jdbc) {
		super(jdbc, "appointment_done", "appointments");
	}

}
