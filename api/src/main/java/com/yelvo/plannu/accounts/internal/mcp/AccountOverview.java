package com.yelvo.plannu.accounts.internal.mcp;

import com.yelvo.plannu.accounts.internal.dto.AccountResponse;
import com.yelvo.plannu.accounts.internal.services.AccountService;
import com.yelvo.plannu.accounts.internal.services.CardService;
import com.yelvo.plannu.mcp.OverviewSection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/** The accounts and card count in plannu_overview. */
@Component
class AccountOverview implements OverviewSection {

	private final AccountService accounts;
	private final CardService cards;

	AccountOverview(AccountService accounts, CardService cards) {
		this.accounts = accounts;
		this.cards = cards;
	}

	@Override
	public String name() {
		return "accounts";
	}

	@Override
	public Object read() {
		List<AccountResponse> active = accounts.list(false, null);
		Map<String, Object> summary = new LinkedHashMap<>();
		summary.put("count", active.size());
		summary.put("cardCount", cards.list(false).size());
		summary.put("totalBalanceCents", active.stream().filter(AccountResponse::includeInTotal).mapToLong(AccountResponse::balanceCents).sum());
		summary.put("items", active.stream().map(a -> Map.of("id", a.id(), "name", a.name(), "kind", a.kind(),
			"balanceCents", a.balanceCents(), "forecastCents", a.forecastCents(), "includeInTotal", a.includeInTotal())).toList());
		return summary;
	}

}
