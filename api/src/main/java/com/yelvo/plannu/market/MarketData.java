package com.yelvo.plannu.market;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Map;
import java.util.Optional;

/**
 * Market data for the other modules: prices, histories, the list of B3 and the rates of the Banco Central. Every answer
 * is the last one the provider gave, kept in the database: a provider that is down leaves the caller with what there was
 * (marked old) and never throws. "Empty" always means there is nothing stored and the provider did not answer.
 */
public interface MarketData {

	/** Last price of each asset by {@link QuotedAsset#quoteKey()}. With {@code refresh} off it only reads what is stored. */
	Map<String, StoredQuote> quotes(Collection<QuotedAsset> assets, boolean refresh);

	Optional<StoredQuote> quote(QuotedAsset asset);

	/** Close on {@code date}, or on the last trading day before it; empty when the history does not reach it. */
	Optional<Close> closeOn(QuotedAsset asset, LocalDate date, LocalDate today);

	Optional<History> history(QuotedAsset asset, HistoryRange range);

	/** The Ibovespa over a range, to compare a portfolio with the market. */
	Optional<History> ibovespa(HistoryRange range);

	/** The code first, then the names that have the text. Empty = the provider did not answer. */
	Optional<java.util.List<MarketAsset>> search(QuotedClass assetClass, String text);

	/** The market to scroll through: papers of a class, the most traded first, or the largest coins. */
	Optional<MarketPage> browse(QuotedClass assetClass, String text, int offset, int limit);

	/** The B3 list, fetched when there is none yet. */
	Optional<java.util.List<MarketAsset>> b3List();

	/** What the stored B3 list says about each paper, without asking the provider. */
	Map<String, MarketAsset> storedB3();

	/** Brings each series up to {@code today}, going back to the date given. Published rates never change. */
	void refreshRates(Map<RateSeries, LocalDate> needed, LocalDate today);

	Rates readRates();

}
