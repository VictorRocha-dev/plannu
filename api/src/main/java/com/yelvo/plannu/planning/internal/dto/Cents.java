package com.yelvo.plannu.planning.internal.dto;

/**
 * Bound of the money fields at the boundary (what the old actions accepted before their own rules ran).
 */
final class Cents {

	static final long MAX = 10_000_000_000_000L;

	private Cents() {
	}

}
