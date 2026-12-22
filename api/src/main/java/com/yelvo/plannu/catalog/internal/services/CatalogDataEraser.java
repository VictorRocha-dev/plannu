package com.yelvo.plannu.catalog.internal.services;

import com.yelvo.plannu.identity.TableWorkspaceEraser;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Takes the tags and categories out of a workspace that is going away (after the ledger, which points at them). Runs in the order of the foreign keys: see WorkspaceDataEraser.
 */
@Component
@Order(70)
class CatalogDataEraser extends TableWorkspaceEraser {

	CatalogDataEraser(JdbcClient jdbc) {
		super(jdbc, "tags", "categories");
	}

}
