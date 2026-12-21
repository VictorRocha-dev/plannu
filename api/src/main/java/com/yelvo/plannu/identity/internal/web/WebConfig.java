package com.yelvo.plannu.identity.internal.web;

import com.yelvo.plannu.identity.internal.services.IdentityService;
import com.yelvo.plannu.identity.internal.services.RequestIdentityContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Resolves user and workspace on every request, after Spring Security and before the controller.
 * Kept apart from IdentityConfig: the interceptor needs the transaction manager that IdentityConfig defines.
 */
@Configuration(proxyBeanMethods = false)
class WebConfig implements WebMvcConfigurer {

	private final IdentityService identityService;
	private final RequestIdentityContext context;

	WebConfig(IdentityService identityService, RequestIdentityContext context) {
		this.identityService = identityService;
		this.context = context;
	}

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(new WorkspaceInterceptor(identityService, context));
	}

}
