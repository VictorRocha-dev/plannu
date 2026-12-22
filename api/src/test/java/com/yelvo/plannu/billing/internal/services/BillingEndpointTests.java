package com.yelvo.plannu.billing.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;

/**
 * The subscription screen over HTTP: its overview, "Assinar", "Cancelar" and the history. Port of web/test/billing-service.test.ts.
 * Asaas is a fake.
 */
class BillingEndpointTests extends BillingTestBase {

	private static Map<String, Object> monthly() {
		return Map.of("plan", "MONTHLY", "cpf", CPF);
	}

	@Test
	void aNewAccountHasNoSubscriptionAndOnePlanOnOffer() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/billing").andExpect(status().isOk())
			.andExpect(jsonPath("$.enabled").value(true)).andExpect(jsonPath("$.status").value("NONE"))
			.andExpect(jsonPath("$.access").value("READ_ONLY")).andExpect(jsonPath("$.trialDaysLeft").doesNotExist())
			.andExpect(jsonPath("$.trialEndsOn").doesNotExist()).andExpect(jsonPath("$.awaitingPayment").value(false))
			.andExpect(jsonPath("$.hasCustomer").value(false)).andExpect(jsonPath("$.canCancel").value(false))
			.andExpect(jsonPath("$.nextCharge").doesNotExist()).andExpect(jsonPath("$.periodEndsOn").doesNotExist())
			.andExpect(jsonPath("$.plans.length()").value(1)).andExpect(jsonPath("$.plans[0].id").value("MONTHLY"))
			.andExpect(jsonPath("$.plans[0].chargeCents").value(1990)).andExpect(jsonPath("$.plans[0].monthlyCents").value(1990));
		// No free period: the first write is refused until the account pays.
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Carteira")).andExpect(status().isPaymentRequired())
			.andExpect(jsonPath("$.code").value("subscription_required"));
		// Reading and exporting stay open.
		api.call(HttpMethod.GET, "/accounts").andExpect(status().isOk());
	}

	@Test
	void theSubscriptionBelongsToThePersonalWorkspaceWhateverWorkspaceTheRequestNames() throws Exception {
		ApiTestSupport api = user();
		api.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/billing").header("X-Workspace-Id", api.workspaceId()))
			.andExpect(status().isOk()).andExpect(jsonPath("$.status").value("NONE"));
	}

	@Test
	void subscribingCreatesTheCustomerAndASubscriptionDueTodayThatReturnsToTheSuccessPage() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isOk())
			.andExpect(jsonPath("$.url").value(org.hamcrest.Matchers.startsWith("https://sandbox.asaas.com/i/sub_")));

		Subscription row = subscriptionOf(api);
		assertThat(asaas.customersAsked).singleElement().satisfies(c -> {
			assertThat(c.cpfCnpj()).isEqualTo("52998224725");
			assertThat(c.externalReference()).isEqualTo(row.userId().toString());
		});
		assertThat(asaas.subscriptionsAsked).singleElement().satisfies(s -> {
			assertThat(s.valueCents()).isEqualTo(1990);
			assertThat(s.cycle()).isEqualTo("MONTHLY");
			assertThat(s.nextDueDate()).isEqualTo(LocalDate.now(ZoneOffset.ofHours(-3)));
			assertThat(s.description()).isEqualTo("Plannu mensal");
			assertThat(s.successUrl()).isEqualTo("http://localhost:5175/assinatura/sucesso");
		});
		// Only Asaas ids are kept: the CPF is nowhere in the row.
		assertThat(row.toString()).doesNotContain("52998224725").doesNotContain("529.982");
		assertThat(row.status()).isEqualTo(SubscriptionStatus.NONE);
		assertThat(row.chargeCents()).isEqualTo(1990);
		assertThat(row.asaasSubscriptionId()).isNotNull();
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.hasCustomer").value(true)).andExpect(jsonPath("$.canCancel").value(true))
			.andExpect(jsonPath("$.awaitingPayment").value(true)).andExpect(jsonPath("$.access").value("READ_ONLY"))
			.andExpect(jsonPath("$.plan").value("MONTHLY"));
	}

	@Test
	void theBillingScreenAsksAsaasWhetherTheChargeWasPaidButNotMoreOftenThanTheInterval() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isOk());
		asaas.calls.clear();

		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("NONE"));
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("NONE"));
		api.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("NONE"));

		// Three screens, one question to Asaas (and none for an account that has nothing to wait for).
		assertThat(asaas.calls).containsExactly("listSubscriptionPayments");
		asaas.calls.clear();
		user().call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("NONE"));
		assertThat(asaas.calls).isEmpty();
	}

	@Test
	void whenAsaasRefusesTheReturnLinkTheSubscriptionIsMadeWithoutIt() throws Exception {
		ApiTestSupport api = user();
		asaas.refuseReturnLink = true;

		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isOk())
			.andExpect(jsonPath("$.url").value(org.hamcrest.Matchers.startsWith("https://sandbox.asaas.com/i/sub_")));

		assertThat(asaas.subscriptionsAsked).singleElement().satisfies(s -> assertThat(s.successUrl()).isNull());
	}

	@Test
	void aSubscriptionThatAsaasForgotIsReplacedAndTheOldOneIsRemovedWhenPossible() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isOk());
		String first = subscriptionOf(api).asaasSubscriptionId();
		asaas.cycles.clear();
		// Removing the old one fails: the new subscription is made anyway.
		asaas.cancelNotFound = true;

		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY")).andExpect(status().isOk());

		assertThat(subscriptionOf(api).asaasSubscriptionId()).isNotEqualTo(first);
		assertThat(asaas.calls).contains("cancelSubscription:" + first);
		assertThat(asaas.subscriptionsAsked).hasSize(2);
	}

	@Test
	void anAsaasFailureWhileCreatingTheSubscriptionIsNotRetriedWithoutTheReturnLink() throws Exception {
		ApiTestSupport api = user();
		change(api, s -> s.withCustomer("cus_known"));
		asaas.failure = new AsaasException(AsaasException.Kind.TIMEOUT, "slow");

		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY")).andExpect(status().isServiceUnavailable());

		assertThat(asaas.calls).containsExactly("createSubscription");
	}

	@Test
	void subscribingAgainReusesTheOpenCharge() throws Exception {
		ApiTestSupport api = user();
		String first = api.read(api.call(HttpMethod.POST, "/billing/subscribe", monthly()), "/url");

		String second = api.read(api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY")), "/url");

		assertThat(second).isEqualTo(first);
		assertThat(asaas.subscriptionsAsked).hasSize(1);
		assertThat(asaas.customersAsked).hasSize(1);
	}

	@Test
	void anInvalidCpfIsRefusedWithoutCallingAsaas() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY", "cpf", "123.456.789-00")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("cpf")).andExpect(jsonPath("$.errors[0].message").value("Informe um CPF válido."));
		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "MONTHLY")).andExpect(status().isBadRequest());
		assertThat(asaas.calls).isEmpty();
	}

	@Test
	void onlyThePlansOnOfferCanBeSubscribed() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("plan", "YEARLY", "cpf", CPF)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("plan"));
		api.call(HttpMethod.POST, "/billing/subscribe", Map.of("cpf", CPF)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("plan"));
		assertThat(asaas.calls).isEmpty();
	}

	@Test
	void anActiveOrCourtesyAccountCannotSubscribe() throws Exception {
		ApiTestSupport api = user();
		change(api, s -> s.withStatus(SubscriptionStatus.ACTIVE));

		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("Sua assinatura já está ativa."));
	}

	@Test
	void aLapsedPersonStartsTheChargeToday() throws Exception {
		ApiTestSupport api = user();
		change(api, s -> s.withStatus(SubscriptionStatus.EXPIRED));

		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isOk());

		assertThat(asaas.subscriptionsAsked.get(0).nextDueDate()).isEqualTo(LocalDate.now(ZoneOffset.ofHours(-3)));
	}

	@Test
	void anAsaasFailureIsToldWithoutLeakingAnything() throws Exception {
		ApiTestSupport api = user();
		asaas.failure = new AsaasException(AsaasException.Kind.TIMEOUT, "timed out for 52998224725");

		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isServiceUnavailable())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.detail").value("Não foi possível falar com o Asaas agora. Tente de novo em instantes."))
			.andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("52998224725"))));

		asaas.failure = new AsaasException(AsaasException.Kind.CONFIG, "no key");
		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.detail").value("Pagamentos indisponíveis no momento."));
	}

	@Test
	void aChargeThatIsNotThereYetAsksToTryAgain() throws Exception {
		ApiTestSupport api = user();
		asaas.invoiceReady = false;

		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.detail").value("A cobrança ainda está sendo gerada. Tente de novo em instantes."));
	}

	@Test
	void cancelingBeforePayingLeavesReadOnlyAndUnlinksTheSubscription() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isOk());
		String subscription = subscriptionOf(api).asaasSubscriptionId();

		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("CANCELED")).andExpect(jsonPath("$.access").value("READ_ONLY"))
			.andExpect(jsonPath("$.canCancel").value(false));

		assertThat(asaas.calls).contains("cancelSubscription:" + subscription);
		assertThat(subscriptionOf(api).asaasSubscriptionId()).isNull();
		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("Não há assinatura para cancelar."));
	}

	@Test
	void cancelingASubscriptionAlreadyRemovedInAsaasStillCancels() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isOk());
		asaas.cancelNotFound = true;

		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELED"));
	}

	@Test
	void cancelingNeedsAsaasUnlessItAlreadyForgotTheSubscription() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isOk());
		asaas.failure = new AsaasException(AsaasException.Kind.NETWORK, "down");

		api.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isServiceUnavailable());
		assertThat(subscriptionOf(api).status()).isEqualTo(SubscriptionStatus.NONE);
	}

	@Test
	void theHistoryIsEmptyBeforeTheFirstSubscribeThenListsChargesNewestFirst() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.GET, "/billing/payments").andExpect(status().isOk()).andExpect(jsonPath("$.available").value(true))
			.andExpect(jsonPath("$.payments.length()").value(0));
		api.call(HttpMethod.POST, "/billing/subscribe", monthly()).andExpect(status().isOk());
		asaas.customerPayments.addAll(List.of(
			new PaymentGateway.Payment("pay_old", LocalDate.parse("2026-11-22"), LocalDate.parse("2026-11-22"), 1990, "RECEIVED", "PIX", null, null, null, false),
			new PaymentGateway.Payment("pay_gone", LocalDate.parse("2026-12-01"), null, 1990, "PENDING", "UNDEFINED", null, null, null, true),
			new PaymentGateway.Payment("pay_new", LocalDate.parse("2026-12-22"), null, 1990, "PENDING", "UNDEFINED", "Plannu mensal", "https://i", null, false)));

		api.call(HttpMethod.GET, "/billing/payments").andExpect(jsonPath("$.available").value(true))
			.andExpect(jsonPath("$.payments.length()").value(2)).andExpect(jsonPath("$.payments[0].id").value("pay_new"))
			.andExpect(jsonPath("$.payments[1].id").value("pay_old")).andExpect(jsonPath("$.payments[1].method").value("PIX"));

		asaas.failure = new AsaasException(AsaasException.Kind.TIMEOUT, "slow");
		api.call(HttpMethod.GET, "/billing/payments").andExpect(status().isOk()).andExpect(jsonPath("$.available").value(false))
			.andExpect(jsonPath("$.payments.length()").value(0));
	}

}
