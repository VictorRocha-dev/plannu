package com.yelvo.plannu.billing.internal;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * Replaces the Asaas client with {@link FakePaymentGateway}, so no test can call Asaas.
 */
@TestConfiguration(proxyBeanMethods = false)
public class FakeBillingConfig {

	@Bean
	@Primary
	FakePaymentGateway fakePaymentGateway() {
		return new FakePaymentGateway();
	}

}
