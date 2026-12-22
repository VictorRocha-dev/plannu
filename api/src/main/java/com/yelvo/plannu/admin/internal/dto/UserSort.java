package com.yelvo.plannu.admin.internal.dto;

/**
 * What the list of people can be sorted by. The constant names are what the {@code sort} parameter accepts.
 */
public enum UserSort {
	name,
	email,
	createdAt,
	lastSeenAt,
	plan,
	status,
	endsAt,
	transactions,
	attachmentBytes
}
