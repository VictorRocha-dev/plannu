package com.yelvo.plannu.billing.internal.rules;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

/**
 * Billing dates. A plain date is a whole day in Brasília (UTC-3, no daylight saving time since 2019): it lasts until
 * 23:59:59.999 of that day. An instant keeps itself. Port of web/src/server/billing/dates.ts.
 */
public final class BillingDates {

	public static final ZoneOffset BRASILIA = ZoneOffset.ofHours(-3);

	private BillingDates() {
	}

	/** The last instant of a billing day; null for no date. */
	public static Instant endOf(LocalDate day) {
		return day == null ? null : day.plusDays(1).atStartOfDay(BRASILIA).toInstant().minusMillis(1);
	}

	/** The Brasília day of an instant; null for none. */
	public static LocalDate dayOf(Instant instant) {
		return instant == null ? null : instant.atOffset(BRASILIA).toLocalDate();
	}

	/** The later of two instants, null-safe. */
	public static Instant later(Instant a, Instant b) {
		if (a == null || b == null) {
			return a == null ? b : a;
		}
		return a.isAfter(b) ? a : b;
	}

	/** The later of two days, null-safe. */
	public static LocalDate laterDay(LocalDate a, LocalDate b) {
		if (a == null || b == null) {
			return a == null ? b : a;
		}
		return a.isAfter(b) ? a : b;
	}

}
