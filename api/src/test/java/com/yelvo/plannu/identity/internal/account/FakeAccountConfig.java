package com.yelvo.plannu.identity.internal.account;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.core.annotation.Order;

/**
 * Replaces the Keycloak client with {@link FakeIdentityRemover}, so no test can call Keycloak, and adds a module that can fail.
 */
@TestConfiguration(proxyBeanMethods = false)
public class FakeAccountConfig {

	@Bean
	@Primary
	FakeIdentityRemover fakeIdentityRemover() {
		return new FakeIdentityRemover();
	}

	@Bean
	@Primary
	FakeAccountMailer fakeAccountMailer() {
		return new FakeAccountMailer();
	}

	@Bean
	@Order(90)
	FlakyEraser flakyEraser() {
		return new FlakyEraser();
	}

	@Bean
	FlakyStep flakyStep() {
		return new FlakyStep();
	}

}
