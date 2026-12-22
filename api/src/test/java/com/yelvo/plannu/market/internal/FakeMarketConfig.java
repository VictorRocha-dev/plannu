package com.yelvo.plannu.market.internal;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * Replaces the market provider with {@link FakeMarketProvider} so no test reaches the network.
 */
@TestConfiguration(proxyBeanMethods = false)
public class FakeMarketConfig {

	@Bean
	@Primary
	FakeMarketProvider fakeMarketProvider() {
		return new FakeMarketProvider();
	}

}
