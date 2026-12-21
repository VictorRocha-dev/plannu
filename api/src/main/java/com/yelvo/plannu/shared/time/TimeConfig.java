package com.yelvo.plannu.shared.time;

import java.time.Clock;
import java.time.ZoneOffset;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The app's notion of "today" is the day in Brasília (UTC-3, fixed: Brazil has no daylight saving time), the same
 * as the web app. Injected as a Clock so rules that depend on today can be tested.
 */
@Configuration(proxyBeanMethods = false)
class TimeConfig {

	@Bean
	Clock clock() {
		return Clock.system(ZoneOffset.ofHours(-3));
	}

}
