package com.yelvo.plannu.preferences.internal.mcp;

import com.yelvo.plannu.mcp.McpTools;
import com.yelvo.plannu.preferences.internal.dto.ListOrder;
import com.yelvo.plannu.preferences.internal.dto.OnboardingRequest;
import com.yelvo.plannu.preferences.internal.dto.OnboardingStatus;
import com.yelvo.plannu.preferences.internal.dto.PreferencesRequest;
import com.yelvo.plannu.preferences.internal.dto.PreferencesResponse;
import com.yelvo.plannu.preferences.internal.services.PreferencesService;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Component;

/**
 * Display preferences and the first-use guide for the assistant. Thin: the rules live in {@link PreferencesService}.
 */
@Component
class PreferenceTools {

	/** The preferences and where the person stands with the first-use guide. */
	record Everything(PreferencesResponse preferences, OnboardingStatus onboarding) {
	}

	private final McpTools tools;
	private final PreferencesService preferences;

	PreferenceTools(McpTools tools, PreferencesService preferences) {
		this.tools = tools;
		this.preferences = preferences;
	}

	@McpTool(name = "preferences_get", title = "Get preferences",
		description = "The display preferences of the workspace (order of the days in the transactions list, daily balance) and "
			+ "onboarding: PENDING when the person has not done the first-use guide, DISMISSED when left for later, DONE when finished.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = true, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult get() {
		return tools.read(() -> new Everything(preferences.get(), preferences.onboarding().status()));
	}

	@McpTool(name = "preferences_save", title = "Change preferences",
		description = "Changes the display preferences; what you leave out keeps its value. transactionsOrder is DESC (newest "
			+ "first) or ASC; dailyBalance shows the balance at the end of each day in the list. onboarding marks the first-use "
			+ "guide as DONE (the assistant did the setup), DISMISSED or PENDING.",
		annotations = @McpTool.McpAnnotations(readOnlyHint = false, destructiveHint = false, idempotentHint = true, openWorldHint = false))
	CallToolResult save(
			@McpToolParam(required = false, description = "DESC or ASC.") ListOrder transactionsOrder,
			@McpToolParam(required = false, description = "Show the daily balance in the list.") Boolean dailyBalance,
			@McpToolParam(required = false, description = "PENDING, DISMISSED or DONE.") OnboardingStatus onboarding) {
		return tools.write(() -> {
			PreferencesResponse current = preferences.get();
			PreferencesResponse saved = transactionsOrder == null && dailyBalance == null ? current
				: preferences.save(tools.valid(new PreferencesRequest(transactionsOrder != null ? transactionsOrder : current.transactionsOrder(),
					dailyBalance != null ? dailyBalance : current.dailyBalance())));
			OnboardingStatus status = onboarding == null ? preferences.onboarding().status()
				: preferences.saveOnboarding(tools.valid(new OnboardingRequest(onboarding))).status();
			return new Everything(saved, status);
		});
	}

}
