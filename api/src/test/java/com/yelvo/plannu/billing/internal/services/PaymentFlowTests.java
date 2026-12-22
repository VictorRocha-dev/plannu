package com.yelvo.plannu.billing.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import com.yelvo.plannu.billing.internal.PaymentBodies;
import com.yelvo.plannu.billing.internal.dto.SubscribeRequest;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.TestPropertySource;

/**
 * Paying inside Plannu: Pix, boleto and card, replacing a pending charge, changing the way to pay and the plan, and what
 * must never be kept or written anywhere (the card). Asaas is a fake.
 */
@ExtendWith(OutputCaptureExtension.class)
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
// The MockMvc request dump is a log of the test harness, not of the app: it is switched off to scan only what the app writes.
@TestPropertySource(properties = { "plannu.billing.status-check-interval=0s",
		"logging.level.org.springframework.test.web.servlet.result=OFF" })
class PaymentFlowTests extends BillingTestBase {

	private static final String NUMBER = PaymentBodies.CARD_NUMBER;

	private ApiTestSupport subscribedWithCard() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isOk());
		return api;
	}

	@Test
	void anApprovedCardActivatesTheAccountAtOnceAndOnlyTheLastFourDigitsAreKept(CapturedOutput output) throws Exception {
		ApiTestSupport api = user();

		String body = api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("ACTIVE")).andExpect(jsonPath("$.access").value("FULL"))
			.andExpect(jsonPath("$.method").value("CREDIT_CARD")).andExpect(jsonPath("$.card.brand").value("VISA"))
			.andExpect(jsonPath("$.card.last4").value("4444")).andExpect(jsonPath("$.pendingPayment").doesNotExist())
			.andReturn().getResponse().getContentAsString();

		assertThat(asaas.subscriptionsAsked).singleElement().satisfies(s -> {
			assertThat(s.card().number()).isEqualTo(NUMBER);
			assertThat(s.card().cvv()).isEqualTo("123");
			assertThat(s.holder().phone()).isEqualTo("11987654321");
			// The buyer's address, not a fixed one of the server.
			assertThat(s.remoteIp()).isEqualTo("127.0.0.1");
			assertThat(s.toString()).doesNotContain(NUMBER).doesNotContain("123").doesNotContain("52998224725");
		});
		// Nothing of the card, the CVV or the CPF in the answer, the logs or any table.
		assertThat(body).doesNotContain(NUMBER).doesNotContain("cvv");
		assertThat(output.getAll()).doesNotContain(NUMBER).doesNotContain("52998224725");
		assertNothingStored(NUMBER, "52998224725", "529.982.247-25");
		assertThat(subscriptionOf(api).cardLast4()).isEqualTo("4444");
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Paid")).andExpect(status().isCreated());
	}

	private void assertNothingStored(String... secrets) {
		for (String table : List.of("subscriptions", "billing_events")) {
			String dump = ownerJdbc().sql("SELECT string_agg(t::text, E'\\n') FROM " + table + " t").query(String.class).optional().orElse("");
			for (String secret : secrets) {
				assertThat(dump).as(table).doesNotContain(secret);
			}
		}
	}

	@Test
	void aRefusedCardIsA422WithTheReasonInPortugueseAndNothingIsLeftBehind(CapturedOutput output) throws Exception {
		ApiTestSupport api = user();
		asaas.cardResult = "REFUSED";

		String body = api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isUnprocessableContent())
			.andExpect(jsonPath("$.code").value("card_refused"))
			.andExpect(jsonPath("$.detail").value("O cartão não foi autorizado. Confira os dados ou use outro cartão."))
			.andReturn().getResponse().getContentAsString();

		assertThat(body).doesNotContain(NUMBER);
		assertThat(output.getAll()).doesNotContain(NUMBER);
		assertThat(subscriptionOf(api).asaasSubscriptionId()).isNull();
		assertThat(subscriptionOf(api).status()).isEqualTo(SubscriptionStatus.NONE);
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.access").value("READ_ONLY")).andExpect(jsonPath("$.pendingPayment").doesNotExist());
	}

	@Test
	void theReasonOfARefusalIsChosenFromWhatAsaasSaidWithoutRepeatingIt() throws Exception {
		ApiTestSupport api = user();
		asaas.cardResult = "REFUSED";
		Map<String, String> reasons = Map.of(
			"Cartão sem limite disponível", "O cartão não tem limite disponível. Use outro cartão.",
			"Cartão de crédito inválido", "Os dados do cartão não conferem. Confira número, validade e código.",
			"Algo inesperado aconteceu", "Não foi possível processar o cartão. Confira os dados ou use outro cartão.");
		for (Map.Entry<String, String> reason : reasons.entrySet()) {
			asaas.refusal = reason.getKey();
			api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isUnprocessableContent())
				.andExpect(jsonPath("$.detail").value(reason.getValue()));
		}
	}

	@Test
	void aCardThatAsaasStillAnalysesWaitsInsteadOfOpeningTheAccount() throws Exception {
		ApiTestSupport api = user();
		asaas.cardResult = "ANALYSIS";

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("NONE")).andExpect(jsonPath("$.access").value("READ_ONLY"))
			.andExpect(jsonPath("$.awaitingPayment").value(true)).andExpect(jsonPath("$.pendingPayment.status").value("IN_ANALYSIS"))
			.andExpect(jsonPath("$.pendingPayment.method").value("CREDIT_CARD")).andExpect(jsonPath("$.pendingPayment.pix").doesNotExist());
		// The same request again is the same analysis, not a second charge.
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isOk());
		assertThat(asaas.subscriptionsAsked).hasSize(1);
	}

	@Test
	void aBoletoShowsTheDigitableLineAndThePdf() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.boleto()).andExpect(status().isOk())
			.andExpect(jsonPath("$.pendingPayment.method").value("BOLETO")).andExpect(jsonPath("$.pendingPayment.status").value("WAITING"))
			.andExpect(jsonPath("$.pendingPayment.boleto.digitableLine").value(org.hamcrest.Matchers.startsWith("23793")))
			.andExpect(jsonPath("$.pendingPayment.boleto.pdfUrl").value(org.hamcrest.Matchers.startsWith("https://sandbox.asaas.com/b/pdf/")))
			.andExpect(jsonPath("$.pendingPayment.pix").doesNotExist()).andExpect(jsonPath("$.pendingPayment.dueDate").exists());
	}

	@Test
	void reloadingShowsTheSamePixWithoutAskingAsaasForAnotherOne() throws Exception {
		ApiTestSupport api = user();
		String code = api.read(api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()), "/pendingPayment/pix/copyPaste");

		for (int i = 0; i < 3; i++) {
			assertThat(api.read(api.call(HttpMethod.GET, "/billing"), "/pendingPayment/pix/copyPaste")).isEqualTo(code);
		}

		assertThat(asaas.subscriptionsAsked).hasSize(1);
		assertThat(asaas.pixCalls.get()).isEqualTo(1);
	}

	@Test
	void switchingTheMethodBeforePayingRemovesTheOldChargeFirstSoTwoAreNeverAlive() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
		String first = subscriptionOf(api).asaasSubscriptionId();

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.boleto()).andExpect(status().isOk())
			.andExpect(jsonPath("$.pendingPayment.method").value("BOLETO")).andExpect(jsonPath("$.method").value("BOLETO"));

		assertThat(asaas.canceled()).containsExactly(first);
		assertThat(asaas.calls.indexOf("cancelSubscription:" + first)).isLessThan(asaas.calls.lastIndexOf("createSubscription"));
		assertThat(subscriptionOf(api).asaasSubscriptionId()).isNotEqualTo(first);
		// The same for the plan: a yearly Pix replaces the monthly one.
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.body("YEARLY", "PIX", null)).andExpect(status().isOk())
			.andExpect(jsonPath("$.pendingPayment.cents").value(19900)).andExpect(jsonPath("$.pendingPayment.plan").value("YEARLY"))
			.andExpect(jsonPath("$.plan").value("YEARLY"));
		assertThat(asaas.canceled()).hasSize(2);
		assertThat(asaas.subscriptionsAsked).extracting(s -> s.valueCents()).containsExactly(1990L, 1990L, 19900L);
	}

	@Test
	void aFailureWhileReplacingTheChargeLeavesNothingAliveToConfuseTheNextTry() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
		asaas.cardResult = "REFUSED";

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isUnprocessableContent());

		// The old Pix was removed before the card was tried, and the account does not point at it any more.
		assertThat(subscriptionOf(api).asaasSubscriptionId()).isNull();
		asaas.cardResult = "APPROVED";
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("ACTIVE"));
	}

	@Test
	void aSecondRequestWhileTheFirstIsStillWithAsaasIsRefusedAtOnceAndNothingIsChargedTwice() throws Exception {
		ApiTestSupport api = user();
		asaas.gate = new java.util.concurrent.CountDownLatch(1);
		ExecutorService pool = Executors.newFixedThreadPool(2);
		try {
			Callable<Integer> click = () -> api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andReturn().getResponse().getStatus();
			Future<Integer> first = pool.submit(click);
			assertThat(asaas.entered.await(20, java.util.concurrent.TimeUnit.SECONDS)).isTrue();

			// The card is with Asaas now: nothing is held here, and the second click does not wait nor repeat it.
			api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isConflict())
				.andExpect(jsonPath("$.code").value("payment_in_progress"));
			asaas.gate.countDown();
			assertThat(first.get()).isEqualTo(200);
		}
		finally {
			asaas.gate.countDown();
			pool.shutdownNow();
		}
		assertThat(asaas.subscriptionsAsked).hasSize(1);
		assertThat(asaas.alive()).hasSize(1);
		// And once it is done, the same request is simply "already paying".
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("already_subscribed"));
	}

	@Test
	void tooManyCardAttemptsAreStopped() throws Exception {
		ApiTestSupport api = user();
		asaas.cardResult = "REFUSED";
		for (int i = 0; i < 5; i++) {
			api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isUnprocessableContent());
		}

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isTooManyRequests())
			.andExpect(jsonPath("$.code").value("too_many_attempts"));
		// Pix is not a card test: it stays open for the same account.
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
	}

	@Test
	void theCardDataIsCheckedWithoutCallingAsaasAndNeverEchoed() throws Exception {
		ApiTestSupport api = user();
		Map<String, Object> card = new HashMap<>(Map.of("holderName", "", "number", "1234", "expiryMonth", "13", "expiryYear", "2001", "cvv", "1"));
		Map<String, Object> body = PaymentBodies.body("MONTHLY", "CREDIT_CARD", card);
		Map<String, Object> holder = PaymentBodies.holder();
		holder.remove("phone");
		holder.put("postalCode", "123");
		holder.put("addressNumber", "");
		body.put("holder", holder);

		String answer = api.call(HttpMethod.POST, "/billing/subscribe", body).andExpect(status().isBadRequest())
			.andReturn().getResponse().getContentAsString();

		assertThat(answer).contains("holder.phone", "holder.postalCode", "holder.addressNumber", "card.holderName", "card.number",
			"card.expiryMonth", "card.cvv").doesNotContain("1234");
		Map<String, Object> noCard = PaymentBodies.body("MONTHLY", "CREDIT_CARD", null);
		api.call(HttpMethod.POST, "/billing/subscribe", noCard).andExpect(status().isBadRequest());
		assertThat(asaas.calls).isEmpty();
	}

	@Test
	void aBrokenBodyWithACardNumberInItIsNotLogged(CapturedOutput output) throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.POST, "/billing/subscribe", "{\"plan\":\"MONTHLY\",\"card\":{\"number\":\"" + NUMBER + "\",\"cvv\":\"cvv-of-the-card\"")
			.andExpect(status().isBadRequest());

		// Not three digits: the log is full of times and ids that would match by chance.
		assertThat(output.getAll()).doesNotContain(NUMBER).doesNotContain("cvv-of-the-card");
	}

	@Test
	void theRequestsNeverPrintTheirSecrets() {
		SubscribeRequest.Card card = new SubscribeRequest.Card("MARIA", NUMBER, "12", "2030", "123");
		SubscribeRequest.Holder holder = new SubscribeRequest.Holder("Maria", "52998224725", "11987654321", "01310100", "10");
		SubscribeRequest request = new SubscribeRequest(Plan.MONTHLY, PaymentMethod.CREDIT_CARD, holder, card);

		assertThat(card.toString()).doesNotContain(NUMBER).doesNotContain("123");
		assertThat(holder.toString()).doesNotContain("52998224725").doesNotContain("Maria");
		assertThat(request.toString()).doesNotContain(NUMBER).doesNotContain("52998224725");
		assertThat(new com.yelvo.plannu.billing.internal.dto.PaymentMethodRequest(PaymentMethod.PIX, holder, card).toString())
			.doesNotContain(NUMBER);
	}

	@Test
	void changingFromPixToBoletoAndSwappingTheCardGoThroughAsaasWithoutKeepingTheNumber(CapturedOutput output) throws Exception {
		ApiTestSupport api = subscribedWithCard();
		String id = subscriptionOf(api).asaasSubscriptionId();
		Map<String, Object> other = new HashMap<>();
		other.put("method", "CREDIT_CARD");
		other.put("holder", PaymentBodies.holder());
		other.put("card", PaymentBodies.card("5555555555559999").get("card"));

		api.call(HttpMethod.POST, "/billing/payment-method", other).andExpect(status().isOk())
			.andExpect(jsonPath("$.card.brand").value("MASTERCARD")).andExpect(jsonPath("$.card.last4").value("9999"));
		api.call(HttpMethod.POST, "/billing/payment-method", Map.of("method", "BOLETO", "holder", PaymentBodies.holder())).andExpect(status().isOk())
			.andExpect(jsonPath("$.method").value("BOLETO")).andExpect(jsonPath("$.card").doesNotExist());

		assertThat(asaas.cardUpdates).containsExactly(id + "|127.0.0.1");
		assertThat(asaas.changes).singleElement().satisfies(c -> assertThat(c.method()).isEqualTo(PaymentMethod.BOLETO));
		assertThat(output.getAll()).doesNotContain("5555555555559999");
		assertNothingStored("5555555555559999", NUMBER);
		assertThat(subscriptionOf(api).cardLast4()).isNull();
	}

	@Test
	void switchingTheMethodOfAnAccountThatHasNotPaidYetReplacesTheCharge() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());

		api.call(HttpMethod.POST, "/billing/payment-method", Map.of("method", "BOLETO", "holder", PaymentBodies.holder())).andExpect(status().isOk())
			.andExpect(jsonPath("$.pendingPayment.method").value("BOLETO"));

		assertThat(asaas.canceled()).hasSize(1);
	}

	@Test
	void changingTheWayToPayNeedsASubscription() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.POST, "/billing/payment-method", Map.of("method", "PIX", "holder", PaymentBodies.holder())).andExpect(status().isConflict());
		api.call(HttpMethod.POST, "/billing/plan", Map.of("plan", "YEARLY")).andExpect(status().isConflict());
	}

	@Test
	void aPlanChangeStartsWithTheNextPeriodAndCanBeTakenBack() throws Exception {
		ApiTestSupport api = subscribedWithCard();
		String id = subscriptionOf(api).asaasSubscriptionId();

		api.call(HttpMethod.POST, "/billing/plan", Map.of("plan", "YEARLY")).andExpect(status().isOk())
			.andExpect(jsonPath("$.plan").value("MONTHLY")).andExpect(jsonPath("$.nextPlan").value("YEARLY"))
			.andExpect(jsonPath("$.nextCharge.cents").value(19900));
		assertThat(asaas.changes).singleElement().satisfies(c -> {
			assertThat(c.valueCents()).isEqualTo(19900L);
			assertThat(c.cycle()).isEqualTo("YEARLY");
		});
		assertThat(subscriptionOf(api).previousChargeCents()).isEqualTo(1990L);
		// The charge generated before the change still arrives with the old price: it is accepted.
		event(uid(), "PAYMENT_CONFIRMED", id, 1990L, "2027-01-22").andExpect(status().isOk());
		assertThat(subscriptionOf(api).status()).isEqualTo(SubscriptionStatus.ACTIVE);

		api.call(HttpMethod.POST, "/billing/plan", Map.of("plan", "MONTHLY")).andExpect(status().isOk())
			.andExpect(jsonPath("$.nextPlan").doesNotExist()).andExpect(jsonPath("$.nextCharge.cents").value(1990));
		api.call(HttpMethod.POST, "/billing/plan", Map.of("plan", "MONTHLY")).andExpect(status().isOk());
		assertThat(asaas.changes).hasSize(2);
		api.call(HttpMethod.POST, "/billing/plan", Map.of("plan", "QUARTERLY")).andExpect(status().isBadRequest());
	}

	@Test
	void aCardIsRefusedAnotherPlanChangeWhenAsaasIsDown() throws Exception {
		ApiTestSupport api = subscribedWithCard();
		asaas.failure = new com.yelvo.plannu.billing.internal.providers.AsaasException(
			com.yelvo.plannu.billing.internal.providers.AsaasException.Kind.TIMEOUT, "slow");

		api.call(HttpMethod.POST, "/billing/plan", Map.of("plan", "YEARLY")).andExpect(status().isServiceUnavailable());

		assertThat(subscriptionOf(api).nextPlan()).isNull();
	}

	@Test
	void anOverdueChargeIsShownAsOverdueAndAHiddenCardRenewalIsNot() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());

		asaas.paymentStatus = "OVERDUE";
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.pendingPayment.status").value("OVERDUE"))
			.andExpect(jsonPath("$.pendingPayment.pix.copyPaste").exists());

		// A card whose renewal is only scheduled has nothing to pay: the screen shows nothing.
		ApiTestSupport card = user();
		card.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isOk());
		asaas.setStatus(subscriptionOf(card).asaasSubscriptionId(), "PENDING");
		change(card, s -> s.withStatus(SubscriptionStatus.ACTIVE));
		card.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.pendingPayment").doesNotExist());
	}

	@Test
	void aPixThatAsaasCannotDrawYetStillShowsTheChargeWithoutItsCode() throws Exception {
		ApiTestSupport api = user();
		asaas.failure = null;
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
		asaas.failure = new com.yelvo.plannu.billing.internal.providers.AsaasException(
			com.yelvo.plannu.billing.internal.providers.AsaasException.Kind.TIMEOUT, "slow");

		api.call(HttpMethod.GET, "/billing").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("NONE"));
	}

	@Test
	void anAsaasTimeoutWhileSubscribingWithACardIsA503NotACardRefusal() throws Exception {
		ApiTestSupport api = user();
		asaas.failure = new com.yelvo.plannu.billing.internal.providers.AsaasException(
			com.yelvo.plannu.billing.internal.providers.AsaasException.Kind.TIMEOUT, "slow");

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isServiceUnavailable());
	}

	@Test
	void aPlanChangeNeedsAPaidSubscriptionAndAMethodChangeNeedsTheHolder() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/plan", Map.of("plan", "MONTHLY")).andExpect(status().isConflict());
		change(api, s -> s.withStatus(SubscriptionStatus.ACTIVE).withPlan(Plan.MONTHLY).withAsaasSubscription("sub_x"));
		api.call(HttpMethod.POST, "/billing/payment-method", Map.of("method", "PIX")).andExpect(status().isBadRequest());
	}

	@Test
	void aPixThatCannotBeDrawnStillShowsTheCharge() throws Exception {
		ApiTestSupport api = user();
		asaas.pixUnavailable = true;

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk())
			.andExpect(jsonPath("$.pendingPayment.method").value("PIX")).andExpect(jsonPath("$.pendingPayment.pix").doesNotExist());
	}

	@Test
	void aChargeWithoutAChosenTypeShowsTheMethodOfTheAccount() throws Exception {
		ApiTestSupport api = user();
		asaas.methodShown = "UNDEFINED";

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.boleto()).andExpect(status().isOk())
			.andExpect(jsonPath("$.pendingPayment.method").value("BOLETO")).andExpect(jsonPath("$.pendingPayment.boleto").exists());
	}

	@Test
	void theNextCardRenewalIsNotShownBeforeItsDay() throws Exception {
		ApiTestSupport api = subscribedWithCard();
		asaas.setStatus(subscriptionOf(api).asaasSubscriptionId(), "PENDING");
		asaas.dueShown = java.time.LocalDate.now().plusDays(20);

		api.call(HttpMethod.POST, "/billing/payment-method", Map.of("method", "CREDIT_CARD", "holder", PaymentBodies.holder(),
			"card", PaymentBodies.card(NUMBER).get("card"))).andExpect(status().isOk()).andExpect(jsonPath("$.pendingPayment").doesNotExist());
	}

	@Test
	void aCardThatAsaasRefusesToSwapIsA422AndAnOutageIsA503() throws Exception {
		ApiTestSupport api = subscribedWithCard();
		Map<String, Object> swap = Map.of("method", "CREDIT_CARD", "holder", PaymentBodies.holder(), "card", PaymentBodies.card(NUMBER).get("card"));
		asaas.failure = new com.yelvo.plannu.billing.internal.providers.AsaasException(
			com.yelvo.plannu.billing.internal.providers.AsaasException.Kind.HTTP, "Asaas answered 400: Cartão inválido", 400, java.util.List.of(), null);

		api.call(HttpMethod.POST, "/billing/payment-method", swap).andExpect(status().isUnprocessableContent())
			.andExpect(jsonPath("$.code").value("card_refused"));

		asaas.failure = new com.yelvo.plannu.billing.internal.providers.AsaasException(
			com.yelvo.plannu.billing.internal.providers.AsaasException.Kind.TIMEOUT, "slow");
		api.call(HttpMethod.POST, "/billing/payment-method", swap).andExpect(status().isServiceUnavailable());
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isConflict());
	}

	@Test
	void anOutageWhileRemovingTheOldChargeStopsTheReplacement() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
		asaas.failure = new com.yelvo.plannu.billing.internal.providers.AsaasException(
			com.yelvo.plannu.billing.internal.providers.AsaasException.Kind.TIMEOUT, "slow");

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.boleto()).andExpect(status().isServiceUnavailable());

		assertThat(asaas.subscriptionsAsked).hasSize(1);
	}

	@Test
	void everyRefusalTextOfAsaasMapsToAReasonThePersonCanActOn() throws Exception {
		asaas.cardResult = "REFUSED";
		Map<String, String> reasons = Map.of(
			"Cartão recusado pela operadora", "O cartão não foi autorizado. Confira os dados ou use outro cartão.",
			"Transação negada", "O cartão não foi autorizado. Confira os dados ou use outro cartão.",
			"Saldo insuficiente", "O cartão não tem limite disponível. Use outro cartão.",
			"Cartão expirado", "Os dados do cartão não conferem. Confira número, validade e código.",
			"Data de vencimento", "Os dados do cartão não conferem. Confira número, validade e código.");
		for (Map.Entry<String, String> reason : reasons.entrySet()) {
			ApiTestSupport api = user();
			asaas.refusal = reason.getKey();
			api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isUnprocessableContent())
				.andExpect(jsonPath("$.detail").value(reason.getValue()));
		}
	}

	@Test
	void anOrphanCardThatIsNotTheOneTypedIsRemovedNotAdopted() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.GET, "/billing").andExpect(status().isOk());
		String orphan = asaas.createBehindOurBack(api.userId(), PaymentMethod.CREDIT_CARD, 1990, "MONTHLY");

		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.card(NUMBER)).andExpect(status().isOk())
			.andExpect(jsonPath("$.card.last4").value("4444"));

		assertThat(asaas.alive()).hasSize(1).doesNotContain(orphan);
	}

}
