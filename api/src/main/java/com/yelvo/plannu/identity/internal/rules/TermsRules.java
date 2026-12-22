package com.yelvo.plannu.identity.internal.rules;

/**
 * Whether a person has to accept the Termos de uso again. Versions are text that sorts chronologically (the date first:
 * 2026-12-23-preliminar), so "newer" is a plain comparison and no table of versions is needed.
 */
public final class TermsRules {

	private TermsRules() {
	}

	/**
	 * @param accepted the version the person accepted, or null when none
	 * @param current the version in force
	 * @return true when nothing was accepted or what was accepted is older than the current version
	 */
	public static boolean acceptanceRequired(String accepted, String current) {
		return accepted == null || accepted.isBlank() || accepted.compareTo(current) < 0;
	}

}
