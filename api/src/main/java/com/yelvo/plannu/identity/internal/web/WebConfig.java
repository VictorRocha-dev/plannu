package com.yelvo.plannu.identity.internal.web;

import com.yelvo.plannu.identity.internal.services.IdentityService;
import com.yelvo.plannu.identity.internal.services.RequestIdentityContext;
import com.yelvo.plannu.shared.demo.DemoCaller;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Resolves user and workspace on every request, after Spring Security and before the controller, then closes the account when it
 * is waiting to be deleted. Kept apart from IdentityConfig: the interceptor needs the transaction manager that IdentityConfig defines.
 */
@Configuration(proxyBeanMethods = false)
class WebConfig implements WebMvcConfigurer {

	/** After the identity interceptor (order 0) and before the subscription guard of billing (order 10). */
	static final int ACCOUNT_GATE = 5;

	private final IdentityService identityService;
	private final RequestIdentityContext context;
	private final DemoCaller demo;

	WebConfig(IdentityService identityService, RequestIdentityContext context, DemoCaller demo) {
		this.identityService = identityService;
		this.context = context;
		this.demo = demo;
	}

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(new WorkspaceInterceptor(identityService, context, demo));
		registry.addInterceptor(new AccountGateInterceptor(context)).order(ACCOUNT_GATE);
	}

}
