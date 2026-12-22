package com.yelvo.plannu.market.internal.config;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.market.internal.providers.HttpMarketDataProvider;
import com.yelvo.plannu.market.internal.providers.MarketDataProvider;
import com.yelvo.plannu.market.internal.providers.MarketUnavailableException;
import java.time.Clock;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** Which provider the configuration builds, from properties alone: nothing here reaches the network. */
class MarketConfigTests {

	private final ApplicationContextRunner runner = new ApplicationContextRunner().withUserConfiguration(MarketConfig.class)
		.withBean(ObjectMapper.class, () -> JsonMapper.builder().build()).withBean(Clock.class, Clock::systemUTC);

	@Test
	void buildsTheHttpProviderByDefaultAndReadsTheBaseAddressesFromProperties() {
		runner.run(context -> assertThat(context.getBean(MarketDataProvider.class)).isInstanceOf(HttpMarketDataProvider.class));
		// Nothing listens on port 1: the call fails with the configured host in the message, which proves the address is the one set.
		runner.withPropertyValues("plannu.market.brapi-url=http://127.0.0.1:1").run(context -> {
			MarketDataProvider provider = context.getBean(MarketDataProvider.class);
			org.assertj.core.api.Assertions.assertThatThrownBy(provider::listB3).isInstanceOf(MarketUnavailableException.class)
				.hasMessage("127.0.0.1 did not answer");
		});
	}

	@Test
	void buildsTheOfflineProviderWhenTurnedOff() {
		runner.withPropertyValues("plannu.market.provider=off").run(context -> {
			assertThat(context.getBean(MarketDataProvider.class)).isNotInstanceOf(HttpMarketDataProvider.class);
			org.assertj.core.api.Assertions.assertThatThrownBy(() -> context.getBean(MarketDataProvider.class).listB3())
				.isInstanceOf(MarketUnavailableException.class);
		});
	}

}
