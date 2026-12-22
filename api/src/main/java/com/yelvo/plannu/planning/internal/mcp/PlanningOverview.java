package com.yelvo.plannu.planning.internal.mcp;

import com.yelvo.plannu.mcp.OverviewSection;
import com.yelvo.plannu.planning.internal.services.BudgetService;
import com.yelvo.plannu.planning.internal.services.ReserveService;
import java.time.Clock;
import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.web.ErrorResponseException;

/** The budget of this month and the reserve, in plannu_overview: exists=false means still to be set up. */
@Component
class PlanningOverview implements OverviewSection {

	private final BudgetService budget;
	private final ReserveService reserve;
	private final Clock clock;

	PlanningOverview(BudgetService budget, ReserveService reserve, Clock clock) {
		this.budget = budget;
		this.reserve = reserve;
		this.clock = clock;
	}

	@Override
	public String name() {
		return "planning";
	}

	@Override
	public Object read() {
		Map<String, Object> summary = new LinkedHashMap<>();
		try {
			summary.put("budget", budget.month(YearMonth.now(clock).toString()));
		}
		catch (ErrorResponseException e) {
			summary.put("budget", Map.of("exists", false));
		}
		try {
			summary.put("reserve", reserve.get());
		}
		catch (ErrorResponseException e) {
			summary.put("reserve", Map.of("exists", false));
		}
		return summary;
	}

}
