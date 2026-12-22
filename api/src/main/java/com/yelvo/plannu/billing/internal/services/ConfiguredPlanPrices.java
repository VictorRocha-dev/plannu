package com.yelvo.plannu.billing.internal.services;

import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.PlanPrices;
import com.yelvo.plannu.billing.internal.config.BillingProperties;
import org.springframework.stereotype.Component;

/**
 * The prices of {@code plannu.billing.monthly-price-cents} and {@code yearly-price-cents}.
 */
@Component
class ConfiguredPlanPrices implements PlanPrices {

	private final BillingProperties properties;

	ConfiguredPlanPrices(BillingProperties properties) {
		this.properties = properties;
	}

	@Override
	public long chargeCents(Plan plan) {
		return plan == Plan.MONTHLY ? properties.monthlyPriceCents() : properties.yearlyPriceCents();
	}

}
