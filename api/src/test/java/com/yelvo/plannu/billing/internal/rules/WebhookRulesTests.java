package com.yelvo.plannu.billing.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.PlanPrices;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Port of web/test/billing-webhook.test.ts (the state changes), with the three flaws of the old code fixed and proved:
 * F7 (a replaced subscription's refund must still revoke), F14 (a late payment must not reactivate a canceled account) and
 * F34 (chargebacks and refunds in progress must revoke). A refund only revokes when it is the payment that defines the
 * period in force (an old month or an old subscription must not take a later payment away).
 */
class WebhookRulesTests {

	private static final LocalDate TODAY = LocalDate.parse("2026-12-15");
	private static final JsonMapper JSON = JsonMapper.builder().build();
	private static final PlanPrices PRICES = plan -> plan == Plan.MONTHLY ? 1990 : 23880;

	private static Subscription row(SubscriptionStatus status, Plan plan, LocalDate periodEnd) {
		return new Subscription(UUID.randomUUID(), UUID.randomUUID(), status, plan, periodEnd, "cus_1", "sub_1", 1990L);
	}

	private static AsaasEvent event(String type, Long cents, String due) {
		return new AsaasEvent("evt", type, "sub_1", "cus_1", cents, due == null ? null : LocalDate.parse(due));
	}

	private static Optional<Subscription> apply(Subscription row, AsaasEvent event, boolean current) {
		return WebhookRules.transition(row, event, TODAY, current, PRICES);
	}

	@Test
	void aConfirmedPaymentActivatesAndPaysUpToOneMonthAfterTheDueDate() {
		Subscription next = apply(row(SubscriptionStatus.NONE, null, null), event("PAYMENT_CONFIRMED", 1990L, "2026-12-22"), true).orElseThrow();
		assertThat(next.status()).isEqualTo(SubscriptionStatus.ACTIVE);
		assertThat(next.plan()).isEqualTo(Plan.MONTHLY);
		assertThat(next.currentPeriodEnd()).isEqualTo(LocalDate.parse("2027-01-22"));
	}

	@Test
	void theYearlyChargeIsRecognisedWhenThePlanHasAPriceAndTheMonthClampsToTheEnd() {
		Subscription next = apply(row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, null), event("PAYMENT_RECEIVED", 23880L, "2027-01-31"), true).orElseThrow();
		assertThat(next.plan()).isEqualTo(Plan.YEARLY);
		assertThat(next.currentPeriodEnd()).isEqualTo(LocalDate.parse("2028-01-31"));
		Subscription monthly = apply(row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, null), event("PAYMENT_RECEIVED", 1990L, "2027-01-31"), true).orElseThrow();
		assertThat(monthly.currentPeriodEnd()).isEqualTo(LocalDate.parse("2027-02-28"));
	}

	@Test
	void anUnknownAmountKeepsThePlanOfTheRowAndNoDueDateMeansToday() {
		Subscription next = apply(row(SubscriptionStatus.PAST_DUE, Plan.YEARLY, null), event("PAYMENT_CONFIRMED", 2600L, null), true).orElseThrow();
		assertThat(next.plan()).isEqualTo(Plan.YEARLY);
		assertThat(next.currentPeriodEnd()).isEqualTo(TODAY.plusMonths(12));
		Subscription fresh = apply(row(SubscriptionStatus.NONE, null, null), event("PAYMENT_CONFIRMED", null, null), true).orElseThrow();
		assertThat(fresh.plan()).isEqualTo(Plan.MONTHLY);
	}

	@Test
	void thePaidPeriodNeverMovesBack() {
		Subscription next = apply(row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, LocalDate.parse("2027-03-01")), event("PAYMENT_RECEIVED", 1990L, "2026-12-15"), true).orElseThrow();
		assertThat(next.currentPeriodEnd()).isEqualTo(LocalDate.parse("2027-03-01"));
	}

	@Test
	void overdueMakesPastDueUnlessThePeriodIsAlreadyPaidOrTheAccountIsGone() {
		assertThat(apply(row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, LocalDate.parse("2026-12-10")), event("PAYMENT_OVERDUE", 1990L, "2026-12-10"), true).orElseThrow().status())
			.isEqualTo(SubscriptionStatus.PAST_DUE);
		assertThat(apply(row(SubscriptionStatus.NONE, null, null), event("PAYMENT_OVERDUE", 1990L, null), true).orElseThrow().status())
			.isEqualTo(SubscriptionStatus.PAST_DUE);
		assertThat(apply(row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, LocalDate.parse("2027-01-10")), event("PAYMENT_OVERDUE", 1990L, "2026-12-10"), true)).isEmpty();
		assertThat(apply(row(SubscriptionStatus.CANCELED, Plan.MONTHLY, null), event("PAYMENT_OVERDUE", 1990L, null), true)).isEmpty();
		assertThat(apply(row(SubscriptionStatus.EXPIRED, Plan.MONTHLY, null), event("PAYMENT_OVERDUE", 1990L, null), true)).isEmpty();
	}

	@Test
	void aDeletedChargeCancelsUnlessThePlanIsActive() {
		assertThat(apply(row(SubscriptionStatus.PAST_DUE, Plan.MONTHLY, null), event("PAYMENT_DELETED", null, null), true).orElseThrow().status())
			.isEqualTo(SubscriptionStatus.CANCELED);
		assertThat(apply(row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, null), event("PAYMENT_DELETED", null, null), true)).isEmpty();
	}

	@Test
	void aDeletedOrInactivatedSubscriptionCancels() {
		assertThat(apply(row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, null), event("SUBSCRIPTION_DELETED", null, null), true).orElseThrow().status())
			.isEqualTo(SubscriptionStatus.CANCELED);
		assertThat(apply(row(SubscriptionStatus.NONE, null, null), event("SUBSCRIPTION_INACTIVATED", null, null), true).orElseThrow().status())
			.isEqualTo(SubscriptionStatus.CANCELED);
		assertThat(apply(row(SubscriptionStatus.CANCELED, null, null), event("SUBSCRIPTION_DELETED", null, null), true)).isEmpty();
	}

	@Test
	void otherEventsChangeNothing() {
		assertThat(apply(row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, null), event("PAYMENT_CREATED", null, null), true)).isEmpty();
	}

	@Test
	void aRefundEndsThePaidAccessToday() {
		Subscription next = apply(row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, LocalDate.parse("2027-01-10")), event("PAYMENT_REFUNDED", 1990L, null), true).orElseThrow();
		assertThat(next.status()).isEqualTo(SubscriptionStatus.CANCELED);
		assertThat(next.currentPeriodEnd()).isEqualTo(TODAY);
	}

	@Test
	void f7TheRefundOfAReplacedSubscriptionStillRevokes() {
		Subscription replaced = row(SubscriptionStatus.CANCELED, Plan.MONTHLY, LocalDate.parse("2027-01-10"));
		Subscription next = apply(replaced, event("PAYMENT_REFUNDED", 1990L, null), false).orElseThrow();
		assertThat(next.currentPeriodEnd()).isEqualTo(TODAY);
		assertThat(AccessRules.accessOf(next, TODAY.plusDays(1).atStartOfDay().toInstant(BillingDates.BRASILIA))).isEqualTo(Access.READ_ONLY);
	}

	@Test
	void f7OtherEventsOfAReplacedSubscriptionChangeNothing() {
		Subscription row = row(SubscriptionStatus.NONE, Plan.MONTHLY, null);
		assertThat(apply(row, event("SUBSCRIPTION_DELETED", null, null), false)).isEmpty();
		assertThat(apply(row, event("PAYMENT_OVERDUE", null, null), false)).isEmpty();
		assertThat(apply(row, event("PAYMENT_DELETED", null, null), false)).isEmpty();
	}

	@Test
	void f14ALatePaymentOfACanceledSubscriptionDoesNotReactivateIt() {
		Subscription canceled = row(SubscriptionStatus.CANCELED, Plan.MONTHLY, LocalDate.parse("2027-01-15"));
		Subscription next = apply(canceled, event("PAYMENT_RECEIVED", 1990L, "2026-12-15"), false).orElseThrow();
		assertThat(next.status()).isEqualTo(SubscriptionStatus.CANCELED);
		assertThat(next.currentPeriodEnd()).isEqualTo(LocalDate.parse("2027-01-15"));
	}

	@Test
	void f34ChargebacksAndRefundsInProgressRevoke() {
		for (String type : new String[] { "PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_CHARGEBACK_DISPUTE",
			"PAYMENT_AWAITING_CHARGEBACK_REVERSAL", "PAYMENT_REFUND_IN_PROGRESS", "PAYMENT_RECEIVED_IN_CASH_UNDONE" }) {
			Subscription next = apply(row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, LocalDate.parse("2027-06-01")), event(type, 1990L, null), true).orElseThrow();
			assertThat(next.status()).as(type).isEqualTo(SubscriptionStatus.CANCELED);
			assertThat(next.currentPeriodEnd()).as(type).isEqualTo(TODAY);
		}
	}

	@Test
	void aRefundOfAnOldPaymentDoesNotEraseALaterOne() {
		// Month 1 (due 2026-11-15) paid up to 2026-12-15; month 2 (due 2026-12-15) paid up to 2027-01-15.
		Subscription paidTwice = row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, LocalDate.parse("2027-01-15"));
		assertThat(apply(paidTwice, event("PAYMENT_REFUNDED", 1990L, "2026-11-15"), true)).isEmpty();
		assertThat(apply(paidTwice, event("PAYMENT_CHARGEBACK_REQUESTED", 1990L, "2026-11-15"), true)).isEmpty();
		// The refund of the payment that defines the period in force still revokes.
		Subscription revoked = apply(paidTwice, event("PAYMENT_REFUNDED", 1990L, "2026-12-15"), true).orElseThrow();
		assertThat(revoked.currentPeriodEnd()).isEqualTo(TODAY);
		assertThat(revoked.status()).isEqualTo(SubscriptionStatus.CANCELED);
	}

	@Test
	void aRefundOfAnOldSubscriptionDoesNotEraseTheNewOne() {
		// A paid on 2026-01-10 (to 2026-02-10); B paid later, due 2026-12-15, to 2027-01-15.
		Subscription newOne = row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, LocalDate.parse("2027-01-15"));
		assertThat(apply(newOne, event("PAYMENT_REFUNDED", 1990L, "2026-01-10"), false)).isEmpty();
	}

	@Test
	void aRefundWithoutADueDateStaysConservative() {
		Subscription paid = row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, LocalDate.parse("2027-01-15"));
		assertThat(apply(paid, event("PAYMENT_REFUNDED", 1990L, null), true).orElseThrow().currentPeriodEnd()).isEqualTo(TODAY);
		// And a row with no paid period has nothing to compare with.
		assertThat(apply(row(SubscriptionStatus.ACTIVE, Plan.MONTHLY, null), event("PAYMENT_REFUNDED", 1990L, "2026-01-10"), true)).isPresent();
	}

	@Test
	void anEventOfAnotherCustomerOrAnotherAmountIsNotTrusted() {
		Subscription row = row(SubscriptionStatus.NONE, Plan.MONTHLY, null);
		assertThat(WebhookRules.consistent(row, event("PAYMENT_CONFIRMED", 1990L, null), true)).isTrue();
		assertThat(WebhookRules.consistent(row, new AsaasEvent("e", "PAYMENT_CONFIRMED", "sub_1", "cus_other", 1990L, null), true)).isFalse();
		assertThat(WebhookRules.consistent(row, event("PAYMENT_CONFIRMED", 100L, null), true)).isFalse();
		assertThat(WebhookRules.consistent(row, event("PAYMENT_RECEIVED", 100L, null), true)).isFalse();
		// Only a payment of the current subscription is compared with its price; other events and old subscriptions are not.
		assertThat(WebhookRules.consistent(row, event("PAYMENT_OVERDUE", 100L, null), true)).isTrue();
		assertThat(WebhookRules.consistent(row, event("PAYMENT_CONFIRMED", 100L, null), false)).isTrue();
		// Missing data on either side is not a mismatch.
		assertThat(WebhookRules.consistent(row, new AsaasEvent("e", "PAYMENT_CONFIRMED", "sub_1", null, null, null), true)).isTrue();
		assertThat(WebhookRules.consistent(row.withCustomer(null).withChargeCents(null), event("PAYMENT_CONFIRMED", 100L, null), true)).isTrue();
	}

	@Test
	void parsesAnEventAndRejectsWhatIsNotOne() throws Exception {
		JsonNode body = JSON.readTree("{\"id\":\"e1\",\"event\":\"PAYMENT_CONFIRMED\",\"payment\":{\"subscription\":\"sub_9\",\"customer\":\"cus_9\",\"value\":19.9,\"dueDate\":\"2026-12-22\"}}");
		AsaasEvent parsed = AsaasEvent.parse(body).orElseThrow();
		assertThat(parsed).isEqualTo(new AsaasEvent("e1", "PAYMENT_CONFIRMED", "sub_9", "cus_9", 1990L, LocalDate.parse("2026-12-22")));
		AsaasEvent fromSubscription = AsaasEvent.parse(JSON.readTree("{\"id\":\"e2\",\"event\":\"SUBSCRIPTION_DELETED\",\"subscription\":{\"id\":\"sub_3\"}}")).orElseThrow();
		assertThat(fromSubscription.subscriptionId()).isEqualTo("sub_3");
		assertThat(AsaasEvent.parse(JSON.readTree("{\"id\":\"e3\",\"event\":\"PAYMENT_CREATED\",\"payment\":{\"dueDate\":\"not a date\"}}")).orElseThrow().dueDate()).isNull();
		assertThat(AsaasEvent.parse(JSON.readTree("{\"event\":\"X\"}"))).isEmpty();
		assertThat(AsaasEvent.parse(JSON.readTree("{\"id\":\"x\"}"))).isEmpty();
		assertThat(AsaasEvent.parse(JSON.readTree("[1]"))).isEmpty();
		assertThat(AsaasEvent.parse(null)).isEmpty();
	}

	@Test
	void theTokenIsComparedWithoutLeavingAnythingOut() {
		assertThat(WebhookRules.tokenMatches("secret", "secret")).isTrue();
		assertThat(WebhookRules.tokenMatches("secret", "secreT")).isFalse();
		assertThat(WebhookRules.tokenMatches("", "")).isFalse();
		assertThat(WebhookRules.tokenMatches(null, "secret")).isFalse();
		assertThat(WebhookRules.tokenMatches("secret", null)).isFalse();
		assertThat(WebhookRules.tokenMatches("secret", "")).isFalse();
	}

	@Test
	void theStoredPayloadHasNoCardNorDocumentAtAnyDepth() throws Exception {
		JsonNode body = JSON.readTree("{\"id\":\"e1\",\"creditCard\":{\"number\":\"4111\"},\"payment\":{\"cpfCnpj\":\"52998224725\",\"remoteIp\":\"1.2.3.4\","
			+ "\"items\":[{\"creditCardToken\":\"t\",\"ok\":1}],\"value\":10}}");
		String stored = WebhookRules.storedPayload(body);
		assertThat(stored).doesNotContain("4111", "52998224725", "1.2.3.4", "creditCardToken").contains("\"ok\":1", "\"value\":10");
	}

	@Test
	void theWritePolicyIsDecidedByMethodWithAnExplicitAllowList() {
		assertThat(WritePolicy.needsFullAccess("GET", "/transactions")).isFalse();
		assertThat(WritePolicy.needsFullAccess("head", "/transactions")).isFalse();
		assertThat(WritePolicy.needsFullAccess("POST", "/transactions")).isTrue();
		assertThat(WritePolicy.needsFullAccess("DELETE", null)).isTrue();
		assertThat(WritePolicy.needsFullAccess("POST", "/billing/subscribe")).isFalse();
		assertThat(WritePolicy.needsFullAccess("PUT", "/billing/subscribe")).isTrue();
	}

}
