package com.yelvo.plannu.demo.internal.services;

import com.yelvo.plannu.demo.internal.repositories.DemoRepository;
import com.yelvo.plannu.demo.internal.rules.DemoStory;
import com.yelvo.plannu.identity.UserProvisioning;
import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.identity.WorkspaceScope;
import com.yelvo.plannu.market.HistoryRange;
import com.yelvo.plannu.market.MarketData;
import com.yelvo.plannu.market.QuotedAsset;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.RateSeries;
import com.yelvo.plannu.shared.demo.DemoIdentity;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Keeps the example account of the demo: one fixed user with a workspace of its own that every visitor reads and nobody can
 * change. Refreshing replaces everything with the story of the given day, in one transaction, so a visitor sees the old
 * account or the new one and never half of each. Refreshing twice gives the same account.
 * The quotes the demo shows are asked of the market here, once a day: a visitor never makes a provider call (see MarketService).
 */
@Service
public class DemoAccountService {

	private static final QuotedAsset BITCOIN = new QuotedAsset(QuotedClass.CRYPTO, "BTC");

	private final UserProvisioning provisioning;
	private final WorkspaceScope scope;
	private final TransactionTemplate transactions;
	private final DemoRepository repository;
	private final MarketData market;
	private final Clock clock;

	DemoAccountService(UserProvisioning provisioning, WorkspaceScope scope, PlatformTransactionManager txManager,
			DemoRepository repository, MarketData market, Clock clock) {
		this.provisioning = provisioning;
		this.scope = scope;
		this.transactions = new TransactionTemplate(txManager);
		this.repository = repository;
		this.market = market;
		this.clock = clock;
	}

	/** Rewrites the example account for today and warms the market data it shows. */
	public void refresh() {
		LocalDate today = LocalDate.now(clock);
		// The market first: the Bitcoin of the story is bought at a price that leaves a small gain at today's.
		warmMarket(today);
		seed(today, bitcoinPrice());
	}

	/** Rewrites the example account as it was on {@code today}; returns the user, whose personal workspace holds it. */
	public UserRef seed(LocalDate today) {
		return seed(today, null);
	}

	private UserRef seed(LocalDate today, Double bitcoinPrice) {
		UserRef user = provisioning.provision(DemoIdentity.SUBJECT, DemoIdentity.EMAIL, DemoIdentity.NAME);
		UUID workspace = user.personalWorkspaceId();
		var story = DemoStory.of(today, bitcoinPrice);
		scope.callIn(workspace, () -> transactions.execute(status -> {
			repository.lock();
			repository.wipe(workspace);
			repository.insert(workspace, story);
			return null;
		}));
		return user;
	}

	/** The stored price of Bitcoin in reais, or null when the market has none (the story then uses its own). */
	private Double bitcoinPrice() {
		try {
			var stored = market.quotes(List.of(BITCOIN), false).get(BITCOIN.quoteKey());
			return stored == null ? null : stored.data().price();
		}
		catch (RuntimeException e) {
			return null;
		}
	}

	/** Prices, histories and rates for the portfolio of the story; the market keeps what the providers answer. */
	private void warmMarket(LocalDate today) {
		market.refreshRates(Map.of(RateSeries.CDI, today.minusMonths(12), RateSeries.SELIC, today.minusMonths(12)), today);
		market.quotes(List.of(BITCOIN), true);
		for (HistoryRange range : HistoryRange.values()) {
			market.history(BITCOIN, range);
			market.ibovespa(range);
		}
		market.b3List();
	}

}
