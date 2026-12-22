package com.yelvo.plannu.reports.internal.mcp;

import com.yelvo.plannu.mcp.OverviewSection;
import com.yelvo.plannu.reports.internal.dto.PendingBillResponse;
import com.yelvo.plannu.reports.internal.dto.ReportKind;
import com.yelvo.plannu.reports.internal.services.OverviewService;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/** This month's income and expenses and the bills waiting, in plannu_overview. */
@Component
class MonthOverview implements OverviewSection {

	private final OverviewService overview;

	MonthOverview(OverviewService overview) {
		this.overview = overview;
	}

	@Override
	public String name() {
		return "month";
	}

	@Override
	public Object read() {
		List<PendingBillResponse> toPay = overview.pending(ReportKind.EXPENSE);
		List<PendingBillResponse> toReceive = overview.pending(ReportKind.INCOME);
		Map<String, Object> summary = new LinkedHashMap<>();
		summary.put("totals", overview.monthTotals(null));
		summary.put("billsToPayCount", toPay.size());
		summary.put("toReceiveCount", toReceive.size());
		return summary;
	}

}
