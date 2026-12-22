package com.yelvo.plannu.investments.internal.services;

import com.yelvo.plannu.identity.TableWorkspaceEraser;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Takes the investments, the favorites and their folders out of a workspace that is going away. Runs in the order of the foreign keys: see WorkspaceDataEraser.
 */
@Component
@Order(20)
class InvestmentsDataEraser extends TableWorkspaceEraser {

	InvestmentsDataEraser(JdbcClient jdbc) {
		super(jdbc, "watch_folder_items", "watch_folders", "watchlist", "investment_moves", "investments", "investment_imports", "investment_accounts");
	}

}
