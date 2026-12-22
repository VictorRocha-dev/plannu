package com.yelvo.plannu.billing.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;

/**
 * The Asaas webhook over HTTP (port of web/test/billing-webhook.test.ts), and the three flaws of the old code, each proved:
 * F7, F14 and F34 of the security review of 15/12/2026.
 */
class WebhookEndpointTests extends BillingTestBase {

	private static final LocalDate TODAY_ISH = LocalDate.now(ZoneOffset.ofHours(-3));

	/** A person who subscribed and whose first charge Asaas confirmed: ACTIVE, paid up to a month after the due date. */
	private String paying(ApiTestSupport api) throws Exception {
		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY", "cpf", CPF)).andExpect(status().isOk());
		String subscription = subscriptionOf(api).asaasSubscriptionId();
		event(uid(), "PAYMENT_CONFIRMED", subscription, 1990L, TODAY_ISH.toString()).andExpect(status().isOk())
			.andExpect(jsonPath("$.outcome").value("APPLIED"));
		return subscription;
	}

	@Test
	void withoutTheRightTokenItIs401AndNothingIsDone() throws Exception {
		String body = eventBody(uid(), "PAYMENT_CONFIRMED", "sub_x", 1990L, null);

		webhook(null, body).andExpect(status().isUnauthorized())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
		webhook("wrong", body).andExpect(status().isUnauthorized());
		webhook("", body).andExpect(status().isUnauthorized());
	}

	@Test
	void aBodyThatIsNotAnEventIs400() throws Exception {
		webhook(TOKEN, "{\"event\":\"PAYMENT_CONFIRMED\"}").andExpect(status().isBadRequest());
		webhook(TOKEN, "not json").andExpect(status().isBadRequest());
		webhook(TOKEN, "").andExpect(status().isBadRequest());
	}

	@Test
	void anEventOfNoSubscriptionOfOursIsStoredAndIgnoredAndARedeliveryIsADuplicate() throws Exception {
		String id = uid();

		event(id, "PAYMENT_CREATED", "sub_nobody", 1990L, null).andExpect(status().isOk()).andExpect(jsonPath("$.received").value(true))
			.andExpect(jsonPath("$.outcome").value("IGNORED"));
		event(id, "PAYMENT_CREATED", "sub_nobody", 1990L, null).andExpect(jsonPath("$.outcome").value("DUPLICATE"));
		webhook(TOKEN, "{\"id\":\"" + uid() + "\",\"event\":\"PAYMENT_CREATED\",\"payment\":{\"id\":\"pay_one_off\"}}")
			.andExpect(jsonPath("$.outcome").value("IGNORED"));
	}

	@Test
	void aConfirmedPaymentActivatesTheAccountRightAway() throws Exception {
		ApiTestSupport api = user();
		String id = uid();
		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY", "cpf", CPF)).andExpect(status().isOk());
		String subscription = subscriptionOf(api).asaasSubscriptionId();
		// The account's subscription is cached by the guard; the webhook must make the change visible at once.
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("NONE"));

		event(id, "PAYMENT_CONFIRMED", subscription, 1990L, "2026-12-22").andExpect(jsonPath("$.outcome").value("APPLIED"));
		event(id, "PAYMENT_CONFIRMED", subscription, 1990L, "2027-06-22").andExpect(jsonPath("$.outcome").value("DUPLICATE"));

		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("ACTIVE")).andExpect(jsonPath("$.periodEndsOn").value("2027-01-22"))
			.andExpect(jsonPath("$.awaitingPayment").value(false)).andExpect(jsonPath("$.access").value("FULL"));
	}

	@Test
	void aCourtesyAccountIsNeverChangedByAsaas() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY", "cpf", CPF)).andExpect(status().isOk());
		String subscription = subscriptionOf(api).asaasSubscriptionId();
		change(api, s -> s.withStatus(SubscriptionStatus.COMP));

		event(uid(), "SUBSCRIPTION_DELETED", subscription, null, null).andExpect(jsonPath("$.outcome").value("IGNORED"));

		assertThat(subscriptionOf(api).status()).isEqualTo(SubscriptionStatus.COMP);
	}

	@Test
	void overdueThenTheGraceThenReadOnly() throws Exception {
		ApiTestSupport api = user();
		String subscription = paying(api);

		event(uid(), "PAYMENT_OVERDUE", subscription, 1990L, "2099-01-01").andExpect(jsonPath("$.outcome").value("APPLIED"));

		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("PAST_DUE")).andExpect(jsonPath("$.access").value("FULL"));
	}

	@Test
	void f7TheRefundOfASubscriptionTheAccountReplacedStillRevokesThePaidPeriod() throws Exception {
		ApiTestSupport api = user();
		String first = paying(api);
		LocalDate paidUntil = TODAY_ISH.plusMonths(1);
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.periodEndsOn").value(paidUntil.toString()));
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk());
		// Subscribing again after canceling used to overwrite the id, so the refund of the first charge matched nothing.
		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY")).andExpect(status().isOk());
		String second = subscriptionOf(api).asaasSubscriptionId();
		assertThat(second).isNotEqualTo(first);
		assertThat(asaas.subscriptionsAsked.get(1).nextDueDate()).isEqualTo(paidUntil);

		event(uid(), "PAYMENT_REFUNDED", first, 1990L, null).andExpect(jsonPath("$.outcome").value("APPLIED"));

		Subscription row = subscriptionOf(api);
		assertThat(row.currentPeriodEnd()).isEqualTo(LocalDate.now(ZoneOffset.ofHours(-3)));
		assertThat(row.status()).isEqualTo(SubscriptionStatus.CANCELED);
		assertThat(row.asaasSubscriptionId()).isEqualTo(second);
	}

	@Test
	void f7AReplacedSubscriptionsOtherEventsDoNotTouchTheCurrentOne() throws Exception {
		ApiTestSupport api = user();
		String first = paying(api);
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk());
		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY")).andExpect(status().isOk());
		Subscription before = subscriptionOf(api);

		event(uid(), "SUBSCRIPTION_DELETED", first, null, null).andExpect(jsonPath("$.outcome").value("IGNORED"));
		event(uid(), "PAYMENT_OVERDUE", first, 1990L, "2099-01-01").andExpect(jsonPath("$.outcome").value("IGNORED"));

		assertThat(subscriptionOf(api)).isEqualTo(before);
	}

	@Test
	void f14ALatePaymentAfterCancelingDoesNotBringTheAccountBackToActive() throws Exception {
		ApiTestSupport api = user();
		String subscription = paying(api);
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk());
		LocalDate paidUntil = subscriptionOf(api).currentPeriodEnd();

		// The card payment is credited after the cancellation: the second event of the same charge.
		event(uid(), "PAYMENT_RECEIVED", subscription, 1990L, TODAY_ISH.toString()).andExpect(status().isOk());

		Subscription row = subscriptionOf(api);
		assertThat(row.status()).isEqualTo(SubscriptionStatus.CANCELED);
		assertThat(row.currentPeriodEnd()).isEqualTo(paidUntil);
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("CANCELED"));
	}

	@Test
	void f14ActiveEndsWhenThePaidPeriodPlusGraceIsOver() throws Exception {
		ApiTestSupport api = user();
		paying(api);
		change(api, s -> s.withPeriodEnd(LocalDate.now(ZoneOffset.ofHours(-3)).minusDays(10)));

		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("ACTIVE")).andExpect(jsonPath("$.access").value("READ_ONLY"));
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Late")).andExpect(status().isPaymentRequired());
	}

	@Test
	void f34ChargebacksAndRefundsInProgressTakeTheAccessBack() throws Exception {
		for (String type : new String[] { "PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_CHARGEBACK_DISPUTE", "PAYMENT_REFUND_IN_PROGRESS" }) {
			ApiTestSupport api = user();
			String subscription = paying(api);

			event(uid(), type, subscription, 1990L, null).andExpect(jsonPath("$.outcome").value("APPLIED"));

			Subscription row = subscriptionOf(api);
			assertThat(row.status()).as(type).isEqualTo(SubscriptionStatus.CANCELED);
			assertThat(row.currentPeriodEnd()).as(type).isEqualTo(LocalDate.now(ZoneOffset.ofHours(-3)));
		}
	}

	@Test
	void b1TheRefundOfAnOldSubscriptionDoesNotRevokeTheNewPaidPeriod() throws Exception {
		ApiTestSupport api = user();
		String first = paying(api);
		LocalDate firstEnd = subscriptionOf(api).currentPeriodEnd();
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk());
		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY")).andExpect(status().isOk());
		String second = subscriptionOf(api).asaasSubscriptionId();
		event(uid(), "PAYMENT_CONFIRMED", second, 1990L, firstEnd.toString()).andExpect(jsonPath("$.outcome").value("APPLIED"));
		LocalDate secondEnd = subscriptionOf(api).currentPeriodEnd();
		assertThat(secondEnd).isAfter(firstEnd);

		// A's payment was due on TODAY_ISH: its refund takes back A's month, not B's.
		event(uid(), "PAYMENT_REFUNDED", first, 1990L, TODAY_ISH.toString()).andExpect(jsonPath("$.outcome").value("IGNORED"));

		Subscription row = subscriptionOf(api);
		assertThat(row.status()).isEqualTo(SubscriptionStatus.ACTIVE);
		assertThat(row.currentPeriodEnd()).isEqualTo(secondEnd);
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.access").value("FULL"));
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Still paid")).andExpect(status().isCreated());
	}

	@Test
	void b1TheRefundOfTheFirstMonthMonthsLaterDoesNotEraseTheLaterMonths() throws Exception {
		ApiTestSupport api = user();
		String subscription = paying(api);
		// Months 2 and 3 are paid (their due dates follow the subscription).
		event(uid(), "PAYMENT_CONFIRMED", subscription, 1990L, TODAY_ISH.plusMonths(1).toString());
		event(uid(), "PAYMENT_CONFIRMED", subscription, 1990L, TODAY_ISH.plusMonths(2).toString());
		LocalDate paidUntil = subscriptionOf(api).currentPeriodEnd();
		assertThat(paidUntil).isAfter(TODAY_ISH.plusMonths(2));

		event(uid(), "PAYMENT_REFUNDED", subscription, 1990L, TODAY_ISH.toString()).andExpect(jsonPath("$.outcome").value("IGNORED"));
		assertThat(subscriptionOf(api).currentPeriodEnd()).isEqualTo(paidUntil);

		// The refund of the month that defines the period in force still takes the access back.
		event(uid(), "PAYMENT_REFUNDED", subscription, 1990L, TODAY_ISH.plusMonths(2).toString()).andExpect(jsonPath("$.outcome").value("APPLIED"));
		assertThat(subscriptionOf(api).currentPeriodEnd()).isEqualTo(TODAY_ISH);
	}

	@Test
	void b4AnEventOfAnotherCustomerOrAmountDoesNotActivateTheAccount() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY", "cpf", CPF)).andExpect(status().isOk());
		String subscription = subscriptionOf(api).asaasSubscriptionId();

		webhook(TOKEN, "{\"id\":\"" + uid() + "\",\"event\":\"PAYMENT_CONFIRMED\",\"payment\":{\"subscription\":\"" + subscription
			+ "\",\"customer\":\"cus_someone_else\",\"value\":19.9,\"dueDate\":\"" + TODAY_ISH + "\"}}")
			.andExpect(jsonPath("$.outcome").value("IGNORED"));
		event(uid(), "PAYMENT_CONFIRMED", subscription, 100L, TODAY_ISH.toString()).andExpect(jsonPath("$.outcome").value("IGNORED"));

		assertThat(subscriptionOf(api).status()).isEqualTo(SubscriptionStatus.NONE);
	}

	@Test
	void b4OnlyTheIdAndTypeOfAnEventOfNoOneAreStored() throws Exception {
		String id = uid();
		webhook(TOKEN, "{\"id\":\"" + id + "\",\"event\":\"PAYMENT_CREATED\",\"payment\":{\"subscription\":\"sub_nobody\",\"cpfCnpj\":\"52998224725\","
			+ "\"name\":\"Someone\"}}").andExpect(jsonPath("$.outcome").value("IGNORED"));

		String stored = ownerJdbc().sql("SELECT payload::text FROM billing_events WHERE id = :id").param("id", id).query(String.class).single();
		assertThat(stored).contains(id, "PAYMENT_CREATED").doesNotContain("52998224725", "Someone", "sub_nobody");
	}

	@Test
	void b4TheWebhookBodyIsLimited() throws Exception {
		String big = "{\"id\":\"" + uid() + "\",\"event\":\"PAYMENT_CREATED\",\"pad\":\"" + "x".repeat(70 * 1024) + "\"}";

		webhook(TOKEN, big).andExpect(status().isContentTooLarge());
	}

}
