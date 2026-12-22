package com.yelvo.plannu.planning.internal.services;

import com.yelvo.plannu.identity.TableWorkspaceEraser;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Takes the budget and the reserve out of a workspace that is going away. Runs in the order of the foreign keys: see WorkspaceDataEraser.
 */
@Component
@Order(30)
class PlanningDataEraser extends TableWorkspaceEraser {

	PlanningDataEraser(JdbcClient jdbc) {
		super(jdbc, "budget_month_parts", "budget_months", "budget_parts", "budgets", "reserve_accounts", "reserves");
	}

}
