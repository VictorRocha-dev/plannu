package com.yelvo.plannu.market.internal.config;

import com.yelvo.plannu.market.History;
import com.yelvo.plannu.market.HistoryRange;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.Rate;
import com.yelvo.plannu.market.RateSeries;
import com.yelvo.plannu.market.internal.providers.HttpMarketDataProvider;
import com.yelvo.plannu.market.internal.providers.MarketDataProvider;
import com.yelvo.plannu.market.internal.providers.MarketHosts;
import com.yelvo.plannu.market.internal.providers.MarketUnavailableException;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;

/**
 * Chooses where market data comes from: the public providers ({@code plannu.market.provider=http}, the default) or
 * nowhere ({@code off}: every call fails, so the service answers with what is stored). The test configuration sets
 * {@code off} so nothing can reach the network by accident.
 */
@Configuration(proxyBeanMethods = false)
class MarketConfig {

	@Bean
	@ConditionalOnProperty(name = "plannu.market.provider", havingValue = "http", matchIfMissing = true)
	MarketDataProvider httpMarketDataProvider(ObjectMapper json, Clock clock,
			@Value("${plannu.market.brapi-url:" + MarketHosts.BRAPI + "}") String brapi,
			@Value("${plannu.market.yahoo-chart-url:" + MarketHosts.YAHOO_CHART + "}") String yahooChart,
			@Value("${plannu.market.yahoo-search-url:" + MarketHosts.YAHOO_SEARCH + "}") String yahooSearch,
			@Value("${plannu.market.bcb-url:" + MarketHosts.BCB + "}") String bcb) {
		return new HttpMarketDataProvider(json, clock, new MarketHosts(brapi, yahooChart, yahooSearch, bcb));
	}

	@Bean
	@ConditionalOnProperty(name = "plannu.market.provider", havingValue = "off")
	MarketDataProvider offlineMarketDataProvider() {
		return new MarketDataProvider() {

			private MarketUnavailableException off() {
				return new MarketUnavailableException("Market data is turned off");
			}

			@Override
			public List<MarketAsset> listB3() {
				throw off();
			}

			@Override
			public List<MarketAsset> searchCrypto(String text) {
				throw off();
			}

			@Override
			public Quote quote(QuotedClass assetClass, String symbol) {
				throw off();
			}

			@Override
			public History history(QuotedClass assetClass, String symbol, HistoryRange range) {
				throw off();
			}

			@Override
			public List<Rate> rates(RateSeries series, LocalDate from, LocalDate until) {
				throw off();
			}

			@Override
			public History ibovespa(HistoryRange range) {
				throw off();
			}

		};
	}

}
