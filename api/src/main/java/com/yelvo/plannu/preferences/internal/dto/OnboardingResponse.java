package com.yelvo.plannu.preferences.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Where the workspace stands with the first-use guide. PENDING until it is changed.")
public record OnboardingResponse(OnboardingStatus status) {

	public static final OnboardingResponse DEFAULTS = new OnboardingResponse(OnboardingStatus.PENDING);

}
