package com.yelvo.plannu.investments.internal.services;

import com.yelvo.plannu.investments.internal.dto.EvolutionResponse;
import com.yelvo.plannu.investments.internal.entities.Investment;
import com.yelvo.plannu.investments.internal.entities.InvestmentMove;
import com.yelvo.plannu.investments.internal.repositories.InvestmentMoveRepository;
import com.yelvo.plannu.investments.internal.repositories.InvestmentRepository;
import com.yelvo.plannu.investments.internal.rules.AssetClass;
import com.yelvo.plannu.investments.internal.rules.FixedTerms;
import com.yelvo.plannu.investments.internal.rules.Growth;
import com.yelvo.plannu.investments.internal.rules.IndexKind;
import com.yelvo.plannu.investments.internal.rules.PortfolioSeries;
import com.yelvo.plannu.investments.internal.rules.PricePoint;
import com.yelvo.plannu.investments.internal.rules.SeriesHolding;
import com.yelvo.plannu.investments.internal.rules.SeriesPoint;
import com.yelvo.plannu.market.History;
import com.yelvo.plannu.market.HistoryRange;
import com.yelvo.plannu.market.MarketData;
import com.yelvo.plannu.market.QuotedAsset;
import com.yelvo.plannu.market.RateSeries;
import com.yelvo.plannu.market.Rates;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the portfolio was worth over a range, from the history of each quoted investment and the rates of the fixed ones.
 * Port of web/src/server/evolution.ts.
 */
@Service
@Transactional(propagation = Propagation.NOT_SUPPORTED)
public class EvolutionService {

	private static final Map<HistoryRange, Integer> RANGE_DAYS = Map.of(HistoryRange.D1, 1, HistoryRange.W1, 7, HistoryRange.M1, 31,
		HistoryRange.M3, 92, HistoryRange.M6, 183, HistoryRange.Y1, 365, HistoryRange.Y5, 1826, HistoryRange.MAX, 36500);

	private final InvestmentRepository investments;
	private final InvestmentMoveRepository moves;
	private final MarketData market;
	private final Clock clock;
	private final org.springframework.transaction.support.TransactionTemplate readOnly;

	EvolutionService(InvestmentRepository investments, InvestmentMoveRepository moves, MarketData market, Clock clock,
			org.springframework.transaction.PlatformTransactionManager transactionManager) {
		this.investments = investments;
		this.moves = moves;
		this.market = market;
		this.clock = clock;
		this.readOnly = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
		this.readOnly.setReadOnly(true);
	}

	private record Held(Investment investment, List<InvestmentMove> moves) {
	}

	/** Empty (null) while there is nothing invested. The providers are asked outside any transaction. */
	public EvolutionResponse read(HistoryRange range) {
		LocalDate today = LocalDate.now(clock);
		List<Held> holdings = readOnly.execute(status -> {
			Map<UUID, List<InvestmentMove>> byInvestment = moves.everything().stream().collect(Collectors.groupingBy(m -> m.investmentId));
			return investments.everything().stream().map(i -> new Held(i, byInvestment.getOrDefault(i.id, List.of())))
				.filter(h -> !h.moves().isEmpty()).toList();
		});
		if (holdings == null || holdings.isEmpty()) {
			return null;
		}
		LocalDate first = holdings.stream().map(h -> h.moves().get(0).date).min(Comparator.naturalOrder()).orElse(today);
		LocalDate limit = today.minusDays(RANGE_DAYS.get(range));
		LocalDate from = range == HistoryRange.MAX || limit.isBefore(first) ? first : limit;

		Map<String, List<PricePoint>> prices = new HashMap<>();
		boolean partial = false;
		for (Held h : holdings) {
			QuotedAsset asset = PortfolioService.asQuoted(h.investment());
			if (asset == null) {
				continue;
			}
			Optional<History> history = market.history(asset, range);
			if (history.isEmpty() || history.get().points().isEmpty()) {
				partial = true;
			}
			prices.put(h.investment().id.toString(), history.map(History::points).orElse(List.of()).stream()
				.map(p -> new PricePoint(p.date(), p.price())).toList());
		}

		List<String> quoted = prices.values().stream().flatMap(List::stream).map(PricePoint::at).toList();
		List<String> moments;
		if (quoted.isEmpty()) {
			moments = days(from, today, RANGE_DAYS.get(range) > 400 ? 7 : 1);
		}
		else {
			String start = from.toString();
			TreeSet<String> sorted = new TreeSet<>();
			quoted.stream().filter(at -> at.substring(0, 10).compareTo(start) >= 0).forEach(sorted::add);
			moments = new ArrayList<>(sorted);
		}
		// A daily line ends today even when the market has not opened yet.
		if (!range.intraday() && (moments.isEmpty() || !moments.get(moments.size() - 1).equals(today.toString()))) {
			moments.add(today.toString());
		}

		Map<RateSeries, LocalDate> needed = new EnumMap<>(RateSeries.class);
		needed.put(RateSeries.CDI, from);
		market.refreshRates(needed, today);
		Optional<History> ibovespa = market.ibovespa(range);
		Rates rates = market.readRates();

		List<SeriesHolding> series = holdings.stream().map(h -> new SeriesHolding(h.investment().id.toString(), h.investment().assetClass,
			h.investment().terms(), h.moves().stream().map(InvestmentMove::toMove).toList())).toList();
		List<SeriesPoint> points = PortfolioSeries.series(series, prices, moments, rates).stream()
			.filter(p -> p.valueCents() > 0 || p.costCents() > 0).toList();
		PortfolioSeries.Change change = PortfolioSeries.change(points);
		SeriesPoint start = points.isEmpty() ? null : points.get(0);
		Growth cdiGrowth = Growth.of(new FixedTerms(IndexKind.CDI, 1, null), rates);
		List<PricePoint> ibov = ibovespa.map(History::points).orElse(List.of()).stream().map(p -> new PricePoint(p.date(), p.price())).toList();
		Double ibovStart = null;
		if (start != null) {
			Double at = PortfolioSeries.priceAt(ibov, start.at());
			ibovStart = at != null ? at : ibov.isEmpty() ? null : ibov.get(0).price();
		}
		List<Double> returns = new ArrayList<>();
		List<Double> cdi = new ArrayList<>();
		List<Double> ibovReturns = new ArrayList<>();
		for (SeriesPoint p : points) {
			returns.add(start == null ? null : PortfolioSeries.change(List.of(start, p)).ratio());
			cdi.add(start != null && !rates.cdi().isEmpty() ? cdiGrowth.factor(LocalDate.parse(start.at().substring(0, 10)),
				LocalDate.parse(p.at().substring(0, 10))) - 1 : null);
			Double price = PortfolioSeries.priceAt(ibov, p.at());
			ibovReturns.add(ibovStart != null && ibovStart != 0 && price != null ? price / ibovStart - 1 : null);
		}
		return new EvolutionResponse(points, change.cents(), change.ratio(), partial, start == null ? null : start.at().substring(0, 10),
			returns, new EvolutionResponse.Benchmarks(cdi, ibovReturns));
	}

	private static List<String> days(LocalDate from, LocalDate until, int step) {
		List<String> out = new ArrayList<>();
		for (LocalDate day = until; !day.isBefore(from); day = day.minusDays(step)) {
			out.add(day.toString());
		}
		java.util.Collections.reverse(out);
		return out;
	}

}
