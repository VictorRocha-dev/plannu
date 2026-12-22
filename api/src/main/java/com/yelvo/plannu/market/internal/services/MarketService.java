package com.yelvo.plannu.market.internal.services;

import com.yelvo.plannu.market.Close;
import com.yelvo.plannu.market.History;
import com.yelvo.plannu.market.HistoryRange;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.MarketData;
import com.yelvo.plannu.market.MarketPage;
import com.yelvo.plannu.market.PricePoint;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedAsset;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.Rate;
import com.yelvo.plannu.market.RateSeries;
import com.yelvo.plannu.market.Rates;
import com.yelvo.plannu.market.StoredQuote;
import com.yelvo.plannu.market.internal.providers.MarketDataProvider;
import com.yelvo.plannu.market.internal.repositories.MarketCacheRepository;
import com.yelvo.plannu.market.internal.rules.Coins;
import com.yelvo.plannu.market.internal.rules.Texts;
import com.yelvo.plannu.shared.demo.DemoCaller;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Market data with the last answer kept in the database: a provider that is down leaves the caller with what it had.
 * Port of web/src/server/market/store.ts. The tables are shared by every workspace.
 * Deliberately not transactional: a provider call can take seconds, and inside a transaction it would hold a pooled
 * connection (plus a second one for the cache write, which runs in a transaction of its own) while it waits. Each
 * cache statement is short and stands alone; a caller's transaction, when there is one, is joined by the plain reads.
 * The public demo never makes a provider call: it reads what is stored, as fresh, and the daily refresh of the demo keeps
 * that up to date, so a visitor can neither cost a call nor ask the provider for anything at will.
 */
@Service
public class MarketService implements MarketData {

	private static final Logger log = LoggerFactory.getLogger(MarketService.class);

	private static final long MINUTE = 60_000;
	private static final long HOUR = 60 * MINUTE;
	/** Bumped when MarketAsset gains fields, so an old stored list is not served without them. */
	private static final String B3_LIST_KEY = "b3-list:v2";
	private static final long LIST_TTL = 12 * HOUR;
	private static final long QUOTE_TTL = 15 * MINUTE;
	private static final long INTRADAY_TTL = 15 * MINUTE;
	private static final long HISTORY_TTL = 6 * HOUR;
	private static final long RATES_TTL = 6 * HOUR;
	/** A provider that just failed is left alone for a while. */
	private static final long RETRY_AFTER = MINUTE;
	private static final int SEARCH_LIMIT = 20;
	private static final int MAX_TEXT = 40;
	/**
	 * Quotes one call asks the provider for. A list of favorites is the person's, so its size is not ours to trust: the rest
	 * keeps what is stored and is asked for on the next visit, a slice at a time.
	 */
	static final int MAX_FETCHES_PER_CALL = 50;
	/** Providers that failed, and searches that were answered, are remembered for a while; neither is allowed to grow with what people type. */
	static final int MAX_REMEMBERED = 1_000;
	/** The Banco Central gives at most ten years of a daily series at a time. */
	private static final int WINDOW_DAYS = 3600;

	private record Stored<T>(T data, boolean stale) {
	}

	private final MarketDataProvider provider;
	private final MarketCacheRepository cache;
	private final ObjectMapper json;
	private final Clock clock;
	private final DemoCaller demo;
	private final Map<String, Long> failures = bounded();
	private final Map<String, Searched> searches = bounded();

	private record Searched(List<MarketAsset> assets, long at) {
	}

	/** The newest {@link #MAX_REMEMBERED} entries: the oldest goes when a new one comes in. */
	private static <V> Map<String, V> bounded() {
		return Collections.synchronizedMap(new LinkedHashMap<>(16, 0.75f, false) {
			@Override
			protected boolean removeEldestEntry(Map.Entry<String, V> eldest) {
				return size() > MAX_REMEMBERED;
			}
		});
	}

	MarketService(MarketDataProvider provider, MarketCacheRepository cache, ObjectMapper json, Clock clock, DemoCaller demo) {
		this.provider = provider;
		this.cache = cache;
		this.json = json;
		this.clock = clock;
		this.demo = demo;
	}

	// ---- the store

	private <T> Optional<Stored<T>> read(String key, long ttl, long now, TypeReference<T> type) {
		return cache.find(key).flatMap(entry -> {
			try {
				return Optional.of(new Stored<>(json.readValue(entry.payload(), type), now - entry.fetchedAt() > ttl && !demo.isDemo()));
			}
			catch (RuntimeException e) {
				log.warn("Market data of {} could not be read", key);
				return Optional.empty();
			}
		});
	}

	/** Empty when there is nothing stored and the provider did not answer. */
	private <T> Optional<Stored<T>> stored(String key, long ttl, TypeReference<T> type, Supplier<T> load) {
		long now = clock.millis();
		Optional<Stored<T>> before = read(key, ttl, now, type);
		if (demo.isDemo() || before.isPresent() && !before.get().stale()) {
			return before;
		}
		if (now - failures.getOrDefault(key, Long.MIN_VALUE / 2) < RETRY_AFTER) {
			return before;
		}
		T data;
		try {
			data = load.get();
		}
		catch (RuntimeException e) {
			failures.put(key, now);
			log.warn("Market data unavailable ({}): {}", key, e.getMessage());
			return before;
		}
		failures.remove(key);
		try {
			cache.save(key, json.writeValueAsString(data), now);
		}
		catch (RuntimeException e) {
			// A failed write only costs the cache.
			log.warn("Market data not stored ({}): {}", key, e.getMessage());
		}
		return Optional.of(new Stored<>(data, false));
	}

	// ---- quotes

	@Override
	public Map<String, StoredQuote> quotes(Collection<QuotedAsset> assets, boolean refresh) {
		Map<String, QuotedAsset> unique = new LinkedHashMap<>();
		assets.forEach(a -> unique.putIfAbsent(a.quoteKey(), a));
		Map<String, StoredQuote> found = new LinkedHashMap<>();
		int[] fetches = {MAX_FETCHES_PER_CALL};
		unique.forEach((key, asset) -> {
			Optional<Stored<Quote>> quote = read(key, QUOTE_TTL, clock.millis(), new TypeReference<Quote>() { });
			boolean old = quote.isEmpty() || quote.get().stale();
			if (refresh && old && fetches[0] > 0) {
				fetches[0]--;
				quote = stored(key, QUOTE_TTL, new TypeReference<Quote>() { }, () -> provider.quote(asset.assetClass(), asset.symbol()));
			}
			quote.ifPresent(q -> found.put(key, new StoredQuote(q.data(), q.stale())));
		});
		return found;
	}

	@Override
	public Optional<StoredQuote> quote(QuotedAsset asset) {
		return Optional.ofNullable(quotes(List.of(asset), true).get(asset.quoteKey()));
	}

	@Override
	public Optional<History> history(QuotedAsset asset, HistoryRange range) {
		long ttl = range.intraday() ? INTRADAY_TTL : HISTORY_TTL;
		return stored("history:" + asset.quoteKey() + ":" + range.code(), ttl, new TypeReference<History>() { },
			() -> provider.history(asset.assetClass(), asset.symbol(), range)).map(Stored::data);
	}

	@Override
	public Optional<Close> closeOn(QuotedAsset asset, LocalDate date, LocalDate today) {
		long daysAgo = ChronoUnit.DAYS.between(date, today);
		HistoryRange range = daysAgo <= 25 ? HistoryRange.M1 : daysAgo <= 360 ? HistoryRange.Y1 : daysAgo <= 1800 ? HistoryRange.Y5 : HistoryRange.MAX;
		List<PricePoint> points = history(asset, range).map(History::points).orElse(List.of());
		PricePoint found = null;
		for (PricePoint p : points) {
			if (p.date().compareTo(date.toString()) <= 0) {
				found = p;
			}
		}
		return Optional.ofNullable(found).map(p -> new Close(LocalDate.parse(p.date()), p.price()));
	}

	@Override
	public Optional<History> ibovespa(HistoryRange range) {
		long ttl = range.intraday() ? INTRADAY_TTL : HISTORY_TTL;
		return stored("history:ibovespa:" + range.code(), ttl, new TypeReference<History>() { }, () -> provider.ibovespa(range))
			.map(Stored::data);
	}

	// ---- lists and search

	@Override
	public Optional<List<MarketAsset>> b3List() {
		return stored(B3_LIST_KEY, LIST_TTL, new TypeReference<List<MarketAsset>>() { }, provider::listB3).map(Stored::data);
	}

	@Override
	public Map<String, MarketAsset> storedB3() {
		Map<String, MarketAsset> out = new HashMap<>();
		read(B3_LIST_KEY, LIST_TTL, clock.millis(), new TypeReference<List<MarketAsset>>() { })
			.ifPresent(list -> list.data().forEach(a -> out.put(a.symbol(), a)));
		return out;
	}

	private static String wanted(String text) {
		String trimmed = text.strip();
		return Texts.normalize(trimmed.substring(0, Math.min(MAX_TEXT, trimmed.length())));
	}

	@Override
	public Optional<List<MarketAsset>> search(QuotedClass assetClass, String text) {
		return search(assetClass, text, SEARCH_LIMIT);
	}

	private Optional<List<MarketAsset>> search(QuotedClass assetClass, String text, int limit) {
		String wanted = wanted(text);
		if (assetClass == QuotedClass.CRYPTO) {
			if (wanted.isEmpty()) {
				return Optional.of(List.of());
			}
			return searchCrypto(wanted);
		}
		Optional<List<MarketAsset>> all = b3List();
		if (all.isEmpty()) {
			return Optional.empty();
		}
		// The list comes with the most traded ones first, and the sort keeps that order inside each rank.
		List<MarketAsset> matches = new ArrayList<>(all.get().stream()
			.filter(a -> a.assetClass() == assetClass && (a.symbol().toLowerCase().contains(wanted) || Texts.normalize(a.name()).contains(wanted)))
			.toList());
		matches.sort(Comparator.comparingInt(a -> rank(a, wanted)));
		return Optional.of(matches.subList(0, Math.min(limit, matches.size())));
	}

	/**
	 * A search for text the person typed is remembered in memory, a few at a time, and not in the cache table: every text is
	 * new, so a row for each would only grow, in a table every workspace shares.
	 */
	private Optional<List<MarketAsset>> searchCrypto(String wanted) {
		String key = "crypto-search:" + wanted;
		long now = clock.millis();
		Searched before = searches.get(key);
		if (demo.isDemo()) {
			return Optional.ofNullable(before).map(Searched::assets);
		}
		if (before != null && now - before.at() <= LIST_TTL) {
			return Optional.of(before.assets());
		}
		if (now - failures.getOrDefault(key, Long.MIN_VALUE / 2) < RETRY_AFTER) {
			return Optional.ofNullable(before).map(Searched::assets);
		}
		List<MarketAsset> found;
		try {
			found = provider.searchCrypto(wanted);
		}
		catch (RuntimeException e) {
			failures.put(key, now);
			log.warn("Market data unavailable ({}): {}", key, e.getMessage());
			return Optional.ofNullable(before).map(Searched::assets);
		}
		failures.remove(key);
		searches.put(key, new Searched(found, now));
		return Optional.of(found);
	}

	private static int rank(MarketAsset a, String wanted) {
		String symbol = a.symbol().toLowerCase();
		return symbol.equals(wanted) ? 0 : symbol.startsWith(wanted) ? 1 : Texts.normalize(a.name()).startsWith(wanted) ? 2 : 3;
	}

	@Override
	public Optional<MarketPage> browse(QuotedClass assetClass, String text, int offset, int limit) {
		String wanted = wanted(text);
		List<MarketAsset> all;
		if (assetClass == QuotedClass.CRYPTO) {
			List<MarketAsset> listed = Coins.listed().stream()
				.filter(c -> wanted.isEmpty() || c.symbol().toLowerCase().contains(wanted) || Texts.normalize(c.name()).contains(wanted)).toList();
			List<MarketAsset> found = wanted.isEmpty() ? List.of() : search(QuotedClass.CRYPTO, wanted, SEARCH_LIMIT).orElse(List.of());
			all = new ArrayList<>(listed);
			found.stream().filter(f -> listed.stream().noneMatch(c -> c.symbol().equals(f.symbol()))).forEach(all::add);
		}
		else {
			Optional<List<MarketAsset>> result = wanted.isEmpty()
				? b3List().map(list -> list.stream().filter(a -> a.assetClass() == assetClass).toList())
				: search(assetClass, wanted, Integer.MAX_VALUE);
			if (result.isEmpty()) {
				return Optional.empty();
			}
			all = result.get();
		}
		int from = Math.min(offset, all.size());
		return Optional.of(new MarketPage(all.subList(from, Math.min(from + limit, all.size())), all.size()));
	}

	// ---- rates

	private static List<LocalDate[]> windows(LocalDate from, LocalDate until) {
		List<LocalDate[]> out = new ArrayList<>();
		for (LocalDate start = from; !start.isAfter(until); start = start.plusDays(WINDOW_DAYS)) {
			LocalDate end = start.plusDays(WINDOW_DAYS - 1);
			out.add(new LocalDate[] {start, end.isBefore(until) ? end : until});
		}
		return out;
	}

	@Override
	public void refreshRates(Map<RateSeries, LocalDate> needed, LocalDate today) {
		needed.forEach((series, since) -> {
			// The IPCA of a month is dated on its first day, and the poupança may start on the month before.
			LocalDate from = since.minusDays(31);
			stored("rates:" + series.name().toLowerCase() + ":" + from, RATES_TTL, new TypeReference<Boolean>() { }, () -> {
				MarketCacheRepository.Span have = cache.span(series);
				List<LocalDate[]> missing = new ArrayList<>();
				if (have.first() != null && have.last() != null) {
					missing.addAll(windows(from, have.first().minusDays(1)));
					missing.addAll(windows(have.last().plusDays(1), today));
				}
				else {
					missing.addAll(windows(from, today));
				}
				// All the answers first: a window that fails leaves no hole in the middle.
				List<Rate> rates = new ArrayList<>();
				for (LocalDate[] window : missing) {
					rates.addAll(provider.rates(series, window[0], window[1]));
				}
				cache.saveRates(series, rates);
				return Boolean.TRUE;
			});
		});
	}

	@Override
	public Rates readRates() {
		Map<RateSeries, List<Rate>> bySeries = new EnumMap<>(RateSeries.class);
		for (RateSeries series : RateSeries.values()) {
			bySeries.put(series, new ArrayList<>());
		}
		cache.rates().forEach(row -> bySeries.get(row.series()).add(row.rate()));
		return new Rates(bySeries.get(RateSeries.CDI), bySeries.get(RateSeries.SELIC), bySeries.get(RateSeries.IPCA),
			bySeries.get(RateSeries.SAVINGS));
	}

}
