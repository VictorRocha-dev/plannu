package com.yelvo.plannu.identity.internal.config;

import com.yelvo.plannu.identity.CurrentUser;
import com.yelvo.plannu.identity.internal.services.RequestIdentityContext;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.cfg.AvailableSettings;
import org.springframework.boot.hibernate.autoconfigure.HibernatePropertiesCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Wires the workspace into the request (see WebConfig), into Hibernate (tenant resolver) and into every
 * transaction (set_config for Row Level Security).
 */
@Configuration(proxyBeanMethods = false)
class IdentityConfig {

	@Bean
	CurrentUser currentUser(RequestIdentityContext context) {
		return context::user;
	}

	@Bean
	HibernatePropertiesCustomizer workspaceTenantResolver(RequestIdentityContext context) {
		return properties -> properties.put(AvailableSettings.MULTI_TENANT_IDENTIFIER_RESOLVER,
			new WorkspaceTenantIdentifierResolver(context));
	}

	@Bean
	PlatformTransactionManager transactionManager(EntityManagerFactory entityManagerFactory, RequestIdentityContext context) {
		return new WorkspaceScopedTransactionManager(entityManagerFactory, context);
	}

}
