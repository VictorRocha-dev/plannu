package com.yelvo.plannu.market.internal;

import com.yelvo.plannu.market.History;
import com.yelvo.plannu.market.HistoryRange;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.Rate;
import com.yelvo.plannu.market.RateSeries;
import com.yelvo.plannu.market.internal.providers.MarketDataProvider;
import com.yelvo.plannu.market.internal.providers.MarketUnavailableException;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * The market of the tests: prices and rates given by each test, and a count of the calls. Anything not given fails like a
 * provider that is down. It never reaches the network.
 */
public final class FakeMarketProvider implements MarketDataProvider {

	public final Map<String, Quote> quotes = new ConcurrentHashMap<>();
	public final Map<String, History> histories = new ConcurrentHashMap<>();
	public final Map<RateSeries, Double> dailyRates = new ConcurrentHashMap<>();
	public volatile List<MarketAsset> b3 = null;
	public volatile List<MarketAsset> crypto = null;
	public volatile History ibovespa = null;
	public final AtomicInteger calls = new AtomicInteger();
	/** Calls made while a database transaction was open: a real provider would hold a connection while it waits. */
	public final AtomicInteger callsInTransaction = new AtomicInteger();

	private void track() {
		calls.incrementAndGet();
		if (TransactionSynchronizationManager.isActualTransactionActive()) {
			callsInTransaction.incrementAndGet();
		}
	}

	public void reset() {
		quotes.clear();
		histories.clear();
		dailyRates.clear();
		b3 = null;
		crypto = null;
		ibovespa = null;
		calls.set(0);
		callsInTransaction.set(0);
	}

	private static String key(QuotedClass assetClass, String symbol) {
		return assetClass + ":" + symbol;
	}

	public void quote(QuotedClass assetClass, String symbol, Quote quote) {
		quotes.put(key(assetClass, symbol), quote);
	}

	public void history(QuotedClass assetClass, String symbol, History history) {
		histories.put(key(assetClass, symbol), history);
	}

	@Override
	public List<MarketAsset> listB3() {
		track();
		if (b3 == null) {
			throw new MarketUnavailableException("No B3 list in the test");
		}
		return b3;
	}

	@Override
	public List<MarketAsset> searchCrypto(String text) {
		track();
		if (crypto == null) {
			throw new MarketUnavailableException("No coins in the test");
		}
		return crypto;
	}

	@Override
	public Quote quote(QuotedClass assetClass, String symbol) {
		track();
		Quote quote = quotes.get(key(assetClass, symbol));
		if (quote == null) {
			throw new MarketUnavailableException("No quote for " + symbol);
		}
		return quote;
	}

	@Override
	public History history(QuotedClass assetClass, String symbol, HistoryRange range) {
		track();
		History history = histories.get(key(assetClass, symbol));
		if (history == null) {
			throw new MarketUnavailableException("No history for " + symbol);
		}
		return history;
	}

	@Override
	public List<Rate> rates(RateSeries series, LocalDate from, LocalDate until) {
		track();
		Double value = dailyRates.get(series);
		if (value == null) {
			throw new MarketUnavailableException("No rates for " + series);
		}
		List<Rate> out = new ArrayList<>();
		for (LocalDate day = from; !day.isAfter(until); day = day.plusDays(1)) {
			if (day.getDayOfWeek() != DayOfWeek.SATURDAY && day.getDayOfWeek() != DayOfWeek.SUNDAY) {
				out.add(new Rate(day, value));
			}
		}
		return out;
	}

	@Override
	public History ibovespa(HistoryRange range) {
		track();
		if (ibovespa == null) {
			throw new MarketUnavailableException("No Ibovespa in the test");
		}
		return ibovespa;
	}

}
