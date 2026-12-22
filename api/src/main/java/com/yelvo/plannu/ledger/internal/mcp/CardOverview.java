package com.yelvo.plannu.ledger.internal.mcp;

import com.yelvo.plannu.ledger.internal.services.InvoiceService;
import com.yelvo.plannu.mcp.OverviewSection;
import java.util.Map;
import org.springframework.stereotype.Component;

/** The current invoice and available limit of every active card in plannu_overview. */
@Component
class CardOverview implements OverviewSection {

	private final InvoiceService invoices;

	CardOverview(InvoiceService invoices) {
		this.invoices = invoices;
	}

	@Override
	public String name() {
		return "cards";
	}

	@Override
	public Object read() {
		var summaries = invoices.summaries();
		return Map.of("count", summaries.size(), "items", summaries);
	}

}
