package com.yelvo.plannu.accounts.internal.services;

import com.yelvo.plannu.identity.TableWorkspaceEraser;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Takes the accounts and cards out of a workspace that is going away (after the ledger, which points at them). Runs in the order of the foreign keys: see WorkspaceDataEraser.
 */
@Component
@Order(60)
class AccountsDataEraser extends TableWorkspaceEraser {

	AccountsDataEraser(JdbcClient jdbc) {
		super(jdbc, "cards", "accounts");
	}

}
