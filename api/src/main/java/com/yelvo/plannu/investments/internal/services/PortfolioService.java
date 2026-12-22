package com.yelvo.plannu.investments.internal.services;

import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.accounts.AccountRef;
import com.yelvo.plannu.investments.InvestmentPostings;
import com.yelvo.plannu.investments.internal.dto.HoldingResponse;
import com.yelvo.plannu.investments.internal.dto.InvestmentAccountResponse;
import com.yelvo.plannu.investments.internal.dto.InvestmentMoveResponse;
import com.yelvo.plannu.investments.internal.dto.PortfolioResponse;
import com.yelvo.plannu.investments.internal.dto.PriceState;
import com.yelvo.plannu.investments.internal.entities.Investment;
import com.yelvo.plannu.investments.internal.entities.InvestmentMove;
import com.yelvo.plannu.investments.internal.repositories.InvestmentMoveRepository;
import com.yelvo.plannu.investments.internal.repositories.InvestmentRepository;
import com.yelvo.plannu.investments.internal.rules.AssetClass;
import com.yelvo.plannu.investments.internal.rules.FixedTerms;
import com.yelvo.plannu.investments.internal.rules.IndexKind;
import com.yelvo.plannu.investments.internal.rules.Move;
import com.yelvo.plannu.investments.internal.rules.MoveKind;
import com.yelvo.plannu.investments.internal.rules.Position;
import com.yelvo.plannu.investments.internal.rules.Positions;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.MarketData;
import com.yelvo.plannu.market.QuotedAsset;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.RateSeries;
import com.yelvo.plannu.market.Rates;
import com.yelvo.plannu.market.StoredQuote;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.ToLongFunction;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * What the person has invested and what it is worth today: the investments with their moves, the stored prices and the
 * published rates. Reads only what is stored; {@link #refreshMarket} asks the providers for what is missing or old.
 */
@Service
@Transactional(readOnly = true)
public class PortfolioService {

	private static final Logger log = LoggerFactory.getLogger(PortfolioService.class);
	private static final String CRYPTO_SECTOR = "Criptomoedas";

	private final InvestmentRepository investments;
	private final InvestmentMoveRepository moves;
	private final InvestmentAccountService accounts;
	private final AccountDirectory directory;
	private final InvestmentPostings postings;
	private final MarketData market;
	private final Clock clock;
	private final TransactionTemplate readOnly;

	PortfolioService(InvestmentRepository investments, InvestmentMoveRepository moves, InvestmentAccountService accounts,
			AccountDirectory directory, InvestmentPostings postings, MarketData market, Clock clock,
			PlatformTransactionManager transactionManager) {
		this.investments = investments;
		this.moves = moves;
		this.accounts = accounts;
		this.directory = directory;
		this.postings = postings;
		this.market = market;
		this.clock = clock;
		this.readOnly = new TransactionTemplate(transactionManager);
		this.readOnly.setReadOnly(true);
	}

	static QuotedAsset asQuoted(Investment i) {
		return i.assetClass.quoted() && i.symbol != null ? new QuotedAsset(QuotedClass.valueOf(i.assetClass.name()), i.symbol) : null;
	}

	/** The rate series a fixed income index follows; none for PREFIXED. */
	static RateSeries seriesOf(IndexKind kind) {
		return switch (kind) {
			case CDI -> RateSeries.CDI;
			case SELIC -> RateSeries.SELIC;
			case IPCA -> RateSeries.IPCA;
			case SAVINGS -> RateSeries.SAVINGS;
			case PREFIXED -> null;
		};
	}

	/**
	 * Asks the providers for what is missing or old. It never throws because of them, and it holds no transaction while it
	 * waits for them.
	 */
	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	public void refreshMarket() {
		try {
			LocalDate today = LocalDate.now(clock);
			record Stored(List<Investment> all, List<InvestmentMove> moves) {
			}
			// The reads need the workspace of the request, which only a transaction carries; the providers are asked outside it.
			Stored stored = readOnly.execute(status -> new Stored(investments.everything(), moves.everything()));
			List<Investment> all = stored.all();
			Map<UUID, LocalDate> firstMove = new HashMap<>();
			for (InvestmentMove m : stored.moves()) {
				firstMove.putIfAbsent(m.investmentId, m.date);
			}
			Map<RateSeries, LocalDate> needed = new EnumMap<>(RateSeries.class);
			for (Investment i : all) {
				LocalDate first = firstMove.get(i.id);
				RateSeries series = i.indexKind == null ? null : seriesOf(i.indexKind);
				if (first == null || series == null) {
					continue;
				}
				needed.merge(series, first, (a, b) -> a.isBefore(b) ? a : b);
			}
			market.refreshRates(needed, today);
			market.quotes(all.stream().map(PortfolioService::asQuoted).filter(a -> a != null).toList(), true);
		}
		catch (RuntimeException e) {
			log.warn("Market refresh failed: {}", e.getMessage());
		}
	}

	/** Empty (no accounts, no holdings) until there is an account or an investment. It only reads what is stored. */
	public PortfolioResponse read() {
		LocalDate today = LocalDate.now(clock);
		List<InvestmentAccountResponse> accountList = accounts.list();
		List<Investment> all = investments.everything();
		if (accountList.isEmpty() && all.isEmpty()) {
			return new PortfolioResponse(List.of(), List.of(), 0, 0, 0, 0, 0, null);
		}
		List<InvestmentMove> allMoves = moves.everything();
		Rates rates = market.readRates();
		Map<String, StoredQuote> quotes = market.quotes(all.stream().map(PortfolioService::asQuoted).filter(a -> a != null).toList(), false);
		Map<UUID, String> others = otherSides(allMoves);
		Map<String, MarketAsset> b3 = market.storedB3();
		Map<UUID, String> accountNames = directory.accounts(all.stream().map(i -> i.accountId).filter(id -> id != null).distinct().toList())
			.stream().collect(Collectors.toMap(AccountRef::id, AccountRef::name));

		Map<UUID, List<InvestmentMove>> byInvestment = allMoves.stream().collect(Collectors.groupingBy(m -> m.investmentId));
		List<HoldingResponse> holdings = all.stream()
			.map(i -> holding(i, byInvestment.getOrDefault(i.id, List.of()), rates, quotes, others, accountNames, today, b3)).toList();
		LocalDate yearAgo = today.minusDays(365);
		List<HoldingResponse> open = holdings.stream().filter(h -> !h.closed())
			.sorted(Comparator.comparingLong(HoldingResponse::valueCents).reversed()).toList();
		List<HoldingResponse> closed = holdings.stream().filter(HoldingResponse::closed).toList();
		List<HoldingResponse> ordered = new ArrayList<>(open);
		ordered.addAll(closed);
		long dividends12m = allMoves.stream().filter(m -> m.kind == MoveKind.DIVIDEND && m.date.isAfter(yearAgo) && !m.date.isAfter(today))
			.mapToLong(m -> m.amountCents).sum();
		boolean anyDay = open.stream().anyMatch(h -> h.dayCents() != null);
		return new PortfolioResponse(accountList, ordered, sum(open, HoldingResponse::valueCents), sum(open, HoldingResponse::costCents),
			sum(open, HoldingResponse::resultCents), sum(holdings, HoldingResponse::dividendsCents), dividends12m,
			anyDay ? open.stream().mapToLong(h -> h.dayCents() == null ? 0 : h.dayCents()).sum() : null);
	}

	private static long sum(List<HoldingResponse> of, ToLongFunction<HoldingResponse> pick) {
		return of.stream().mapToLong(pick).sum();
	}

	/** The name of the account on the other side of the money of each move. */
	private Map<UUID, String> otherSides(List<InvestmentMove> allMoves) {
		Map<UUID, UUID> sides = postings.otherSides(allMoves.stream().map(m -> m.id).toList());
		Map<UUID, String> names = directory.accounts(sides.values().stream().distinct().toList()).stream()
			.collect(Collectors.toMap(AccountRef::id, AccountRef::name));
		Map<UUID, String> out = new HashMap<>();
		sides.forEach((move, account) -> out.put(move, names.get(account)));
		return out;
	}

	private static HoldingResponse holding(Investment i, List<InvestmentMove> rows, Rates rates, Map<String, StoredQuote> quotes,
			Map<UUID, String> others, Map<UUID, String> accountNames, LocalDate today, Map<String, MarketAsset> b3) {
		FixedTerms terms = i.terms();
		List<Move> list = rows.stream().map(InvestmentMove::toMove).toList();
		Position position = Positions.positionOf(i.assetClass, terms, list, rates, today);
		QuotedAsset asset = asQuoted(i);
		StoredQuote quote = asset == null ? null : quotes.get(asset.quoteKey());
		long value = position.valueCents() != null ? position.valueCents()
			: quote != null ? Math.round(position.quantity() * quote.data().price() * 100) : position.costCents();
		Double previous = quote == null ? null : quote.data().previous();
		PriceState state = asset == null ? PriceState.LIVE : quote == null ? PriceState.NONE : quote.stale() ? PriceState.OLD : PriceState.LIVE;
		String sector = i.assetClass == AssetClass.CRYPTO ? CRYPTO_SECTOR
			: i.symbol != null && b3.get(i.symbol) != null ? b3.get(i.symbol).sector() : null;
		LocalDate valuedOn = null;
		for (InvestmentMove m : rows) {
			if (m.kind == MoveKind.VALUE) {
				valuedOn = m.date;
			}
		}
		List<InvestmentMoveResponse> moveList = new ArrayList<>();
		for (int index = 0; index < rows.size(); index++) {
			InvestmentMove m = rows.get(index);
			moveList.add(0, new InvestmentMoveResponse(m.id, m.kind, m.date, m.quantity, m.amountCents, m.closes, m.costOutCents,
				others.get(m.id), position.gains().get(index)));
		}
		return new HoldingResponse(i.id, i.accountId, i.accountId == null ? null : accountNames.get(i.accountId), i.assetClass, i.name,
			i.symbol, i.product, terms, position.quantity(),
			position.quantity() > 0 ? position.costCents() / 100.0 / position.quantity() : null,
			quote == null ? null : quote.data().price(), previous, state, quote == null ? null : quote.data().at(),
			position.costCents(), value, value - position.costCents(),
			// What was bought today did not exist at yesterday's close.
			quote != null && previous != null
				? Math.round(heldSince(rows, position.quantity(), today) * (quote.data().price() - previous) * 100) : null,
			quote != null && previous != null && previous != 0 ? quote.data().price() / previous - 1 : null, sector,
			position.realizedCents(), position.dividendsCents(), position.closed(), valuedOn, moveList);
	}

	/** Quantity held at the close of the day before {@code today}. */
	private static double heldSince(List<InvestmentMove> rows, double quantity, LocalDate today) {
		double held = quantity;
		for (InvestmentMove m : rows) {
			if (m.date.equals(today) && m.quantity != null && m.quantity != 0) {
				held += m.kind == MoveKind.SELL ? m.quantity : m.kind == MoveKind.BUY ? -m.quantity : 0;
			}
		}
		return Math.max(0, Positions.roundQuantity(held));
	}

	/** Ids of the investments, for callers that only need to know which exist. */
	Set<UUID> ids() {
		return investments.everything().stream().map(i -> i.id).collect(Collectors.toSet());
	}

}
