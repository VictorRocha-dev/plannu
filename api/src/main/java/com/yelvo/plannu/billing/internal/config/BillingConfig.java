package com.yelvo.plannu.billing.internal.config;

import com.yelvo.plannu.billing.internal.providers.HttpAsaasGateway;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;

/**
 * Wires the Asaas client from {@code plannu.billing.asaas.*}. Without an API key the client still exists and every call
 * fails with a "not configured" error, so the app starts and answers that payments are unavailable.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(BillingProperties.class)
class BillingConfig {

	@Bean
	@ConditionalOnMissingBean(PaymentGateway.class)
	PaymentGateway asaasGateway(ObjectMapper json, BillingProperties properties) {
		BillingProperties.Asaas asaas = properties.asaas();
		String host = asaas.baseUrl() == null || asaas.baseUrl().isBlank() ? HttpAsaasGateway.hostOf(asaas.env()) : asaas.baseUrl().trim();
		return new HttpAsaasGateway(json, host, asaas.apiKey(), asaas.timeout(), asaas.cardTimeout());
	}

}
