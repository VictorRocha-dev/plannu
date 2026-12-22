package com.yelvo.plannu.billing.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Port of web/test/billing-access.test.ts, plus the fix of the old rule that let an ACTIVE account edit forever.
 */
class AccessRulesTests {

	private static final Instant NOW = Instant.parse("2026-12-15T15:00:00Z");

	private static Subscription sub(SubscriptionStatus status, Instant trialEnd, LocalDate periodEnd) {
		return new Subscription(UUID.randomUUID(), UUID.randomUUID(), status, Plan.MONTHLY, trialEnd, periodEnd, null, null);
	}

	@Test
	void noSubscriptionIsReadOnly() {
		assertThat(AccessRules.accessOf(null, NOW)).isEqualTo(Access.READ_ONLY);
	}

	@Test
	void trialIsFullUntilItEnds() {
		assertThat(AccessRules.accessOf(sub(SubscriptionStatus.TRIALING, NOW.plusSeconds(60), null), NOW)).isEqualTo(Access.FULL);
		assertThat(AccessRules.accessOf(sub(SubscriptionStatus.TRIALING, NOW.minusSeconds(1), null), NOW)).isEqualTo(Access.READ_ONLY);
		assertThat(AccessRules.accessOf(sub(SubscriptionStatus.TRIALING, null, null), NOW)).isEqualTo(Access.READ_ONLY);
	}

	@Test
	void courtesyIsAlwaysFull() {
		assertThat(AccessRules.accessOf(sub(SubscriptionStatus.COMP, null, null), NOW)).isEqualTo(Access.FULL);
	}

	@Test
	void expiredIsReadOnly() {
		assertThat(AccessRules.accessOf(sub(SubscriptionStatus.EXPIRED, NOW.plusSeconds(999), LocalDate.parse("2027-01-01")), NOW))
			.isEqualTo(Access.READ_ONLY);
	}

	@Test
	void aPaidPeriodLastsTheWholeLastDayInBrasilia() {
		Subscription canceled = sub(SubscriptionStatus.CANCELED, null, LocalDate.parse("2026-12-15"));
		assertThat(AccessRules.accessOf(canceled, Instant.parse("2026-12-16T02:59:59Z"))).isEqualTo(Access.FULL);
		assertThat(AccessRules.accessOf(canceled, Instant.parse("2026-12-16T03:00:00Z"))).isEqualTo(Access.READ_ONLY);
	}

	@Test
	void activeEndsWhenThePaidPeriodPlusGraceIsOver() {
		// F14: a paid month must not give access forever, whatever the status says.
		Subscription active = sub(SubscriptionStatus.ACTIVE, null, LocalDate.parse("2026-12-10"));
		assertThat(AccessRules.accessOf(active, Instant.parse("2026-12-13T14:00:00Z"))).isEqualTo(Access.FULL);
		assertThat(AccessRules.accessOf(active, Instant.parse("2026-12-14T03:00:00Z"))).isEqualTo(Access.READ_ONLY);
		assertThat(AccessRules.accessOf(sub(SubscriptionStatus.ACTIVE, null, null), NOW)).isEqualTo(Access.READ_ONLY);
	}

	@Test
	void pastDueIsFullForTheGraceDaysThenReadOnly() {
		Subscription late = sub(SubscriptionStatus.PAST_DUE, null, LocalDate.parse("2026-12-10"));
		assertThat(AccessRules.accessOf(late, Instant.parse("2026-12-13T14:00:00Z"))).isEqualTo(Access.FULL);
		assertThat(AccessRules.accessOf(late, Instant.parse("2026-12-14T03:00:00Z"))).isEqualTo(Access.READ_ONLY);
		// Without a paid period the trial end counts.
		Subscription neverPaid = sub(SubscriptionStatus.PAST_DUE, Instant.parse("2026-12-14T00:00:00Z"), null);
		assertThat(AccessRules.accessOf(neverPaid, Instant.parse("2026-12-16T00:00:00Z"))).isEqualTo(Access.FULL);
		assertThat(AccessRules.accessOf(neverPaid, Instant.parse("2026-12-17T00:00:01Z"))).isEqualTo(Access.READ_ONLY);
		assertThat(AccessRules.accessOf(sub(SubscriptionStatus.PAST_DUE, null, null), NOW)).isEqualTo(Access.READ_ONLY);
	}

	@Test
	void canceledKeepsWhatWasPaidOrTheTrialWhicheverIsLater() {
		Subscription paid = sub(SubscriptionStatus.CANCELED, NOW.minusSeconds(86400), LocalDate.parse("2026-12-20"));
		assertThat(AccessRules.accessOf(paid, NOW)).isEqualTo(Access.FULL);
		assertThat(AccessRules.accessOf(paid, Instant.parse("2026-12-21T03:00:00Z"))).isEqualTo(Access.READ_ONLY);
		Subscription inTrial = sub(SubscriptionStatus.CANCELED, NOW.plusSeconds(3600), null);
		assertThat(AccessRules.accessOf(inTrial, NOW)).isEqualTo(Access.FULL);
		assertThat(AccessRules.accessOf(sub(SubscriptionStatus.CANCELED, null, null), NOW)).isEqualTo(Access.READ_ONLY);
	}

	@Test
	void datesHelpers() {
		assertThat(BillingDates.endOf(null)).isNull();
		assertThat(BillingDates.dayOf(null)).isNull();
		assertThat(BillingDates.dayOf(Instant.parse("2026-12-16T02:00:00Z"))).isEqualTo(LocalDate.parse("2026-12-15"));
		assertThat(BillingDates.later(null, NOW)).isEqualTo(NOW);
		assertThat(BillingDates.later(NOW, null)).isEqualTo(NOW);
		assertThat(BillingDates.later(NOW, NOW.plusSeconds(1))).isEqualTo(NOW.plusSeconds(1));
		assertThat(BillingDates.later(NOW.plusSeconds(1), NOW)).isEqualTo(NOW.plusSeconds(1));
		assertThat(BillingDates.laterDay(null, LocalDate.MIN)).isEqualTo(LocalDate.MIN);
		assertThat(BillingDates.laterDay(LocalDate.MAX, null)).isEqualTo(LocalDate.MAX);
		assertThat(BillingDates.laterDay(LocalDate.MIN, LocalDate.MAX)).isEqualTo(LocalDate.MAX);
		assertThat(BillingDates.laterDay(LocalDate.MAX, LocalDate.MIN)).isEqualTo(LocalDate.MAX);
		assertThat(BillingDates.daysLeft(NOW.plusSeconds(3 * 3600), NOW)).isEqualTo(1);
		assertThat(BillingDates.daysLeft(NOW.plusSeconds(86400 * 2), NOW)).isEqualTo(2);
		assertThat(BillingDates.daysLeft(NOW.minusSeconds(5), NOW)).isZero();
	}

}
