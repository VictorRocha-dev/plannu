package com.yelvo.plannu.reports.internal.dto;

public record ComparisonChildResponse(String key, String name, boolean isParent, long nowCents, long beforeCents,
		long diffCents) {
}
