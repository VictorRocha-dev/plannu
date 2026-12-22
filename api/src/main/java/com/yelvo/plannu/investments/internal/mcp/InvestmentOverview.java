package com.yelvo.plannu.investments.internal.mcp;

import com.yelvo.plannu.investments.internal.dto.HoldingResponse;
import com.yelvo.plannu.investments.internal.dto.PortfolioResponse;
import com.yelvo.plannu.investments.internal.services.PortfolioService;
import com.yelvo.plannu.mcp.OverviewSection;
import java.util.Map;
import org.springframework.stereotype.Component;

/** Value, cost and result of the portfolio in plannu_overview. */
@Component
class InvestmentOverview implements OverviewSection {

	private final PortfolioService portfolio;

	InvestmentOverview(PortfolioService portfolio) {
		this.portfolio = portfolio;
	}

	@Override
	public String name() {
		return "investments";
	}

	@Override
	public Object read() {
		PortfolioResponse read = portfolio.read();
		return Map.of("accountCount", read.accounts().size(), "holdingCount", read.holdings().stream().filter(h -> !h.closed()).count(),
			"valueCents", read.valueCents(), "costCents", read.costCents(), "resultCents", read.resultCents());
	}

}
