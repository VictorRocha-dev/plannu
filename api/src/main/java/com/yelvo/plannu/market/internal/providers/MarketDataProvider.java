package com.yelvo.plannu.market.internal.providers;

import com.yelvo.plannu.market.History;
import com.yelvo.plannu.market.HistoryRange;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.Rate;
import com.yelvo.plannu.market.RateSeries;
import java.time.LocalDate;
import java.util.List;

/**
 * Where prices come from. Every call may throw: the service around it keeps the last answer. The one adapter of
 * production is {@link HttpMarketDataProvider}; the tests replace it with a fake and never reach the network.
 */
public interface MarketDataProvider {

	List<MarketAsset> listB3();

	List<MarketAsset> searchCrypto(String text);

	Quote quote(QuotedClass assetClass, String symbol);

	History history(QuotedClass assetClass, String symbol, HistoryRange range);

	List<Rate> rates(RateSeries series, LocalDate from, LocalDate until);

	/** Points of the Ibovespa, to compare a portfolio with the market. */
	History ibovespa(HistoryRange range);

}
