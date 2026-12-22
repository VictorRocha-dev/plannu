package com.yelvo.plannu.billing.internal.web;

import com.yelvo.plannu.billing.internal.services.SubscriptionService;
import com.yelvo.plannu.identity.CurrentUser;
import com.yelvo.plannu.shared.demo.DemoCaller;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Registers the write guard after the identity interceptor (order 0), because it needs the user that one resolves.
 */
@Configuration(proxyBeanMethods = false)
class BillingWebConfig implements WebMvcConfigurer {

	static final int AFTER_IDENTITY = 10;

	private final SubscriptionService subscriptions;
	private final CurrentUser currentUser;
	private final DemoCaller demo;

	BillingWebConfig(SubscriptionService subscriptions, CurrentUser currentUser, DemoCaller demo) {
		this.subscriptions = subscriptions;
		this.currentUser = currentUser;
		this.demo = demo;
	}

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(new WriteAccessInterceptor(subscriptions, currentUser, demo)).order(AFTER_IDENTITY);
	}

}
