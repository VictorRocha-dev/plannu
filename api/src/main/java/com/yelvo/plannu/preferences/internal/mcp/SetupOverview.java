package com.yelvo.plannu.preferences.internal.mcp;

import com.yelvo.plannu.mcp.OverviewSection;
import com.yelvo.plannu.preferences.internal.services.PreferencesService;
import java.util.Map;
import org.springframework.stereotype.Component;

/** Whether the first-use guide was done, left for later or never started, in plannu_overview. */
@Component
class SetupOverview implements OverviewSection {

	private final PreferencesService preferences;

	SetupOverview(PreferencesService preferences) {
		this.preferences = preferences;
	}

	@Override
	public String name() {
		return "setup";
	}

	@Override
	public Object read() {
		return Map.of("onboarding", preferences.onboarding().status());
	}

}
