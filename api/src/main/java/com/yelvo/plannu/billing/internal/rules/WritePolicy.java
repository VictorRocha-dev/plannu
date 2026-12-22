package com.yelvo.plannu.billing.internal.rules;

import java.util.Set;

/**
 * Which requests the subscription may stop. Decided by HTTP method: anything that is not a safe method is a write and needs
 * full access, unless it is on {@link #ALLOWED}. So an endpoint added tomorrow is protected without anyone remembering to.
 * The allow list names the mapping (the pattern the handler was registered with, never the text of the URL), and a test walks
 * every mapped endpoint to check each is blocked or listed here.
 * Reads and exports always work: GET, HEAD and OPTIONS are safe.
 */
public final class WritePolicy {

	private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS", "TRACE");

	/**
	 * Writes that stay open when the access is read only, as "METHOD pattern":
	 * <ul>
	 * <li>subscribing, canceling and the Asaas webhook: the way back to full access;
	 * <li>the two import previews: they only read a file and save nothing (the web allowed them too).
	 * </ul>
	 * The writes of the account (PATCH /me, POST /me/terms, DELETE /me, POST /me/restore) are here too: a new account has no subscription yet and must accept the terms, and anyone must be able to leave; preferences are not here because the web does not allow them in read only mode either.
	 */
	public static final Set<String> ALLOWED = Set.of(
		"POST /billing/subscribe",
		"POST /billing/payment-method",
		"POST /billing/plan",
		"POST /billing/cancel",
		"POST /billing/webhook",
		"POST /imports/statements/preview",
		"POST /investments/imports/b3/preview",
		// The owner's panel: security decides who may call it (403 for everyone else), and the owner never pays.
		"POST /admin/grants",
		"DELETE /admin/grants/{id}",
		// The account (name, terms, deletion and restoring it): a new account has no subscription yet and must still accept the
		// terms, and someone whose subscription ended must still be able to leave.
		"PATCH /me",
		"POST /me/terms",
		"DELETE /me",
		"POST /me/restore");

	private WritePolicy() {
	}

	/**
	 * What the public demo may not do: everything {@link #needsFullAccess} stops, with no allow list at all (not even
	 * subscribing, the import previews or preferences), and also the downloads of the data, which a read only account keeps, and the admin panel (the demo is never an administrator).
	 * The demo is a fixed example account shared by every visitor: it never writes, and never takes its data out.
	 *
	 * @param pattern the mapping pattern of the handler, or null when no mapped handler took the request
	 */
	public static boolean refusedToDemo(String method, String pattern) {
		if (!SAFE_METHODS.contains(method.toUpperCase(java.util.Locale.ROOT))) {
			return true;
		}
		return pattern != null && (isUnder(pattern, "/export") || isUnder(pattern, "/admin"));
	}

	private static boolean isUnder(String pattern, String folder) {
		return pattern.equals(folder) || pattern.startsWith(folder + "/");
	}

	/**
	 * @param pattern the mapping pattern of the handler, or null when no mapped handler took the request
	 */
	public static boolean needsFullAccess(String method, String pattern) {
		if (SAFE_METHODS.contains(method.toUpperCase(java.util.Locale.ROOT))) {
			return false;
		}
		return pattern == null || !ALLOWED.contains(method.toUpperCase(java.util.Locale.ROOT) + " " + pattern);
	}

}
