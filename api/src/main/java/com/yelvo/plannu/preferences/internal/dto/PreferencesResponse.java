package com.yelvo.plannu.preferences.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "The display preferences of the workspace. Newest first and no daily balance until changed.")
public record PreferencesResponse(ListOrder transactionsOrder, boolean dailyBalance) {

	public static final PreferencesResponse DEFAULTS = new PreferencesResponse(ListOrder.DESC, false);

}
