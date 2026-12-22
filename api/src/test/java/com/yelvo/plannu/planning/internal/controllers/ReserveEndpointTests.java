package com.yelvo.plannu.planning.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.planning.internal.PlanningTestBase;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * Port of web/test/reserve-server.test.ts: the plan, the accounts it follows, its moves, celebrations and yield.
 */
class ReserveEndpointTests extends PlanningTestBase {

	private JsonNode get(ApiTestSupport api, String path) throws Exception {
		return json.readTree(api.call(HttpMethod.GET, path).andReturn().getResponse().getContentAsString());
	}

	private static Map<String, Object> move(String kind, long reais, String accountId, String other, String date) {
		Map<String, Object> body = new java.util.HashMap<>();
		body.put("kind", kind);
		body.put("amountCents", reais * 100);
		body.put("accountId", accountId);
		body.put("otherAccountId", other);
		body.put("date", date);
		return body;
	}

	@Test
	void hasNoReserveUntilItIsCreated() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/reserve").andExpect(status().isNotFound()).andExpect(jsonPath("$.detail").value("Reserva não encontrada."));
		api.call(HttpMethod.GET, "/reserve/history").andExpect(jsonPath("$.length()").value(0));
		api.call(HttpMethod.GET, "/reserve/movements").andExpect(jsonPath("$.length()").value(0));
		api.call(HttpMethod.POST, "/reserve/celebrations", Map.of("cents", 100)).andExpect(status().isNoContent());
		api.call(HttpMethod.DELETE, "/reserve").andExpect(status().isNoContent());
	}

	@Test
	void createsTheReserveWithItsAccountsAndFollowsTheirBalances() throws Exception {
		ApiTestSupport api = user();
		String savings = account(api, "Poupança");
		String vault = account(api, "Cofre");
		today(TODAY);
		balanceOf(api, savings, 300000, "2026-12-01");
		Map<String, Object> body = reserve(25000, List.of(savings, vault));
		body.put("extraCents", 50000);

		api.call(HttpMethod.PUT, "/reserve", body).andExpect(status().isOk())
			.andExpect(jsonPath("$.plan.targetCents").value(2500000))
			.andExpect(jsonPath("$.plan.accountIds.length()").value(2))
			.andExpect(jsonPath("$.plan.yieldSince").value(TODAY))
			.andExpect(jsonPath("$.currentCents").value(350000))
			.andExpect(jsonPath("$.accounts[?(@.name == 'Poupança')].balanceCents").value(300000));
		api.call(HttpMethod.GET, "/reserve").andExpect(jsonPath("$.accounts.length()").value(2));

		// Another save changes the plan and keeps the same reserve.
		body.put("targetCents", 3000000);
		api.call(HttpMethod.PUT, "/reserve", body).andExpect(status().isOk()).andExpect(jsonPath("$.plan.targetCents").value(3000000));
	}

	@Test
	void rejectsInvalidPlansWithTheOldMessagesAndChangesNothing() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Poupança");
		today(TODAY);
		Map<String, Map<String, Object>> invalid = new LinkedHashMap<>();
		Map<String, Object> body = reserve(0, List.of(account));
		invalid.put("Informe o valor da sua reserva.", body);
		body = reserve(100, List.of(account));
		body.put("extraCents", -1);
		invalid.put("Valor guardado fora das contas inválido.", body);
		body = reserve(100, List.of(account));
		body.put("monthlyCents", -1);
		invalid.put("Valor por mês inválido.", body);
		body = reserve(100, List.of(account));
		body.put("cdiShare", 5.5);
		invalid.put("Informe um percentual do CDI entre 0% e 500%.", body);
		body = reserve(100, List.of(account));
		body.put("cdiRate", 1.5);
		invalid.put("Informe uma taxa do CDI entre 0% e 100% ao ano.", body);
		body = reserve(100, List.of(account));
		body.put("fixedRate", -0.5);
		invalid.put("Informe um rendimento entre 0% e 100% ao ano.", body);
		body = reserve(100, List.of(account));
		body.put("milestones", java.util.stream.LongStream.rangeClosed(1, 31).boxed().toList());
		invalid.put("Use no máximo 30 etapas.", body);
		body = reserve(100, List.of(account));
		body.put("planMode", "DATE");
		body.put("targetMonth", "2026-12");
		invalid.put("Escolha um mês depois deste.", body);
		body = reserve(100, List.of("00000000-0000-0000-0000-000000000999"));
		invalid.put("Conta não encontrada.", body);

		for (var entry : invalid.entrySet()) {
			api.call(HttpMethod.PUT, "/reserve", entry.getValue()).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.detail").value(entry.getKey()));
		}
		api.call(HttpMethod.GET, "/reserve").andExpect(status().isNotFound());
		Map<String, Object> noRate = reserve(100, List.of(account));
		noRate.remove("cdiRate");
		api.call(HttpMethod.PUT, "/reserve", noRate).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("cdiRate"));

		// A date plan accepts a later month.
		Map<String, Object> dated = reserve(100, List.of(account));
		dated.put("planMode", "DATE");
		dated.put("targetMonth", "2027-01");
		api.call(HttpMethod.PUT, "/reserve", dated).andExpect(status().isOk()).andExpect(jsonPath("$.plan.targetMonth").value("2027-01"));
	}

	@Test
	void normalizesTheCustomStepsAndNeverCelebratesWhatWasAlreadyReached() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Poupança");
		today(TODAY);
		balanceOf(api, account, 150000, "2026-12-01");
		Map<String, Object> body = reserve(300, List.of(account));
		body.put("milestones", List.of(5000, 1000, 5000, 0, 100000, 20000));

		api.call(HttpMethod.PUT, "/reserve", body).andExpect(status().isOk())
			.andExpect(jsonPath("$.plan.milestones[0]").value(1000))
			.andExpect(jsonPath("$.plan.milestones[1]").value(5000))
			.andExpect(jsonPath("$.plan.celebratedCents").value(30000));

		// Raising the target moves the steps: what is already reached is still not news.
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(account))).andExpect(status().isOk())
			.andExpect(jsonPath("$.plan.milestones").isEmpty());
	}

	@Test
	void celebratesAStepOnlyOnceAndNeverGoesBack() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Poupança");
		today(TODAY);
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(account))).andExpect(status().isOk());

		api.call(HttpMethod.POST, "/reserve/celebrations", Map.of("cents", 200000)).andExpect(status().isNoContent());
		api.call(HttpMethod.POST, "/reserve/celebrations", Map.of("cents", 100000)).andExpect(status().isNoContent());
		api.call(HttpMethod.GET, "/reserve").andExpect(jsonPath("$.plan.celebratedCents").value(200000));
		api.call(HttpMethod.POST, "/reserve/celebrations", Map.of("cents", -1)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Etapa inválida."));
	}

	@Test
	void resetsTheYieldDayWhenTheAccountsChange() throws Exception {
		ApiTestSupport api = user();
		String first = account(api, "Poupança");
		String second = account(api, "Cofre");
		today("2026-12-01");
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(first))).andExpect(jsonPath("$.plan.yieldSince").value("2026-12-01"));

		today(TODAY);
		api.call(HttpMethod.PUT, "/reserve", reserve(30000, List.of(first))).andExpect(jsonPath("$.plan.yieldSince").value("2026-12-01"));
		api.call(HttpMethod.PUT, "/reserve", reserve(30000, List.of(first, second))).andExpect(jsonPath("$.plan.yieldSince").value(TODAY));
	}

	@Test
	void estimatesTheYieldOfTheClosedBusinessDays() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Poupança");
		today("2026-12-10");
		balanceOf(api, account, 1000000, "2026-12-01");
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(account))).andExpect(status().isOk())
			.andExpect(jsonPath("$.pendingYieldCents").value(0));

		// Thursday 10 is not closed until Friday 11 has passed; then 10.000,00 x 0,050788% = 5,08.
		today("2026-12-11");
		api.call(HttpMethod.GET, "/reserve").andExpect(jsonPath("$.pendingYieldCents").value(0));
		today("2026-12-12");
		api.call(HttpMethod.GET, "/reserve").andExpect(jsonPath("$.pendingYieldCents").value(508));
		// The weekend adds nothing.
		today("2026-12-13");
		api.call(HttpMethod.GET, "/reserve").andExpect(jsonPath("$.pendingYieldCents").value(508));
	}

	@Test
	void postsTheYieldAsAnAdjustmentAndStartsCountingAgainFromYesterday() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Poupança");
		String outside = account(api, "Corrente");
		today("2026-12-10");
		balanceOf(api, account, 1000000, "2026-12-01");
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(account))).andExpect(status().isOk());
		today(TODAY);

		api.call(HttpMethod.POST, "/reserve/yield", Map.of("accountId", account, "amountCents", 0)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Informe o valor do rendimento."));
		api.call(HttpMethod.POST, "/reserve/yield", Map.of("accountId", outside, "amountCents", 508)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha uma conta da reserva."));
		api.call(HttpMethod.POST, "/reserve/yield", Map.of("accountId", account, "amountCents", 508)).andExpect(status().isNoContent());

		api.call(HttpMethod.GET, "/reserve").andExpect(jsonPath("$.currentCents").value(1000508))
			.andExpect(jsonPath("$.plan.yieldSince").value("2026-12-13")).andExpect(jsonPath("$.pendingYieldCents").value(0));
		// An adjustment is not income: the month's income stays empty.
		api.call(HttpMethod.GET, "/reserve/movements").andExpect(jsonPath("$[0].type").value("ADJUSTMENT"))
			.andExpect(jsonPath("$[0].cents").value(508));
	}

	@Test
	void movesMoneyBetweenAnAccountAndTheReserveAndKeepsTheBalanceAfterEach() throws Exception {
		ApiTestSupport api = user();
		String savings = account(api, "Poupança");
		String checking = account(api, "Corrente");
		today(TODAY);
		balanceOf(api, checking, 500000, "2026-12-01");
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(savings))).andExpect(status().isOk());

		// From the checking account: a transfer. From outside: an income.
		api.call(HttpMethod.POST, "/reserve/moves", move("DEPOSIT", 1000, savings, checking, "2026-12-02")).andExpect(status().isCreated())
			.andExpect(jsonPath("$.transactionId").isNotEmpty());
		api.call(HttpMethod.POST, "/reserve/moves", move("DEPOSIT", 200, savings, null, "2026-12-03")).andExpect(status().isCreated());
		Map<String, Object> withdrawal = move("WITHDRAWAL", 300, savings, null, "2026-12-04");
		withdrawal.put("reason", "HEALTH");
		withdrawal.put("notes", "  consulta  ");
		api.call(HttpMethod.POST, "/reserve/moves", withdrawal).andExpect(status().isCreated());

		assertThat(balance(api, savings)).isEqualTo(90000);
		assertThat(balance(api, checking)).isEqualTo(400000);
		JsonNode movements = get(api, "/reserve/movements");
		assertThat(movements.size()).isEqualTo(3);
		assertThat(movements.get(0).get("reserveKind").asText()).isEqualTo("WITHDRAWAL");
		assertThat(movements.get(0).get("reason").asText()).isEqualTo("HEALTH");
		assertThat(movements.get(0).get("notes").asText()).isEqualTo("consulta");
		assertThat(movements.get(0).get("cents").asLong()).isEqualTo(-30000);
		assertThat(movements.get(0).get("balanceCents").asLong()).isEqualTo(90000);
		assertThat(movements.get(1).get("balanceCents").asLong()).isEqualTo(120000);
		assertThat(movements.get(2).get("otherAccount").asText()).isEqualTo("Corrente");
		assertThat(movements.get(2).get("balanceCents").asLong()).isEqualTo(100000);
		api.call(HttpMethod.GET, "/reserve/movements?limit=1").andExpect(jsonPath("$.length()").value(1));
	}

	@Test
	void rejectsInvalidMovesWithTheOldMessagesAndMovesNothing() throws Exception {
		ApiTestSupport api = user();
		String savings = account(api, "Poupança");
		String vault = account(api, "Cofre");
		String checking = account(api, "Corrente");
		today(TODAY);
		balanceOf(api, savings, 10000, "2026-12-01");
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(savings, vault))).andExpect(status().isOk());

		Map<String, Map<String, Object>> invalid = new LinkedHashMap<>();
		invalid.put("Informe o valor.", move("DEPOSIT", 0, savings, null, "2026-12-02"));
		invalid.put("Escolha uma data até hoje.", move("DEPOSIT", 10, savings, null, "2026-12-15"));
		invalid.put("Escolha duas contas diferentes.", move("DEPOSIT", 10, savings, savings, "2026-12-02"));
		invalid.put("Escolha uma conta da reserva.", move("DEPOSIT", 10, checking, null, "2026-12-02"));
		invalid.put("O valor é maior do que o saldo guardado nesta conta.", move("WITHDRAWAL", 101, savings, null, "2026-12-02"));
		invalid.put("Conta não encontrada.", move("DEPOSIT", 10, savings, "00000000-0000-0000-0000-000000000999", "2026-12-02"));
		invalid.put("Esta conta já faz parte da reserva. Escolha outra.", move("DEPOSIT", 10, savings, vault, "2026-12-02"));

		for (var entry : invalid.entrySet()) {
			api.call(HttpMethod.POST, "/reserve/moves", entry.getValue()).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.detail").value(entry.getKey()));
		}
		assertThat(balance(api, savings)).isEqualTo(10000);
		// The exact balance can be taken out.
		api.call(HttpMethod.POST, "/reserve/moves", move("WITHDRAWAL", 100, savings, null, "2026-12-02")).andExpect(status().isCreated());
		assertThat(balance(api, savings)).isZero();
	}

	@Test
	void theTransactionsOfTheReservePageSayWhatTheyAreForTheDrawerToLockThem() throws Exception {
		ApiTestSupport api = user();
		String savings = account(api, "Poupança");
		today(TODAY);
		balanceOf(api, savings, 100000, "2026-12-01");
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(savings))).andExpect(status().isOk());
		String deposit = api.read(api.call(HttpMethod.POST, "/reserve/moves", move("DEPOSIT", 10, savings, null, "2026-12-02")), "/transactionId");
		String withdrawal = api.read(api.call(HttpMethod.POST, "/reserve/moves", move("WITHDRAWAL", 10, savings, null, "2026-12-03")), "/transactionId");
		String plain = tx(api, expense(savings, "Plain", 100, "2026-12-04"));

		api.call(HttpMethod.GET, "/transactions/" + deposit).andExpect(jsonPath("$.transaction.reserveKind").value("DEPOSIT"))
			.andExpect(jsonPath("$.transaction.investmentKind").value(org.hamcrest.Matchers.nullValue()));
		api.call(HttpMethod.GET, "/transactions/" + withdrawal).andExpect(jsonPath("$.transaction.reserveKind").value("WITHDRAWAL"));
		api.call(HttpMethod.GET, "/transactions/" + plain).andExpect(jsonPath("$.transaction.reserveKind").value(org.hamcrest.Matchers.nullValue()));
	}

	@Test
	void marksAWithdrawalEditedAsAnExpenseAsAMoveThatLeftTheReservePageAndKeepsTheRows() throws Exception {
		ApiTestSupport api = user();
		String savings = account(api, "Poupança");
		today(TODAY);
		balanceOf(api, savings, 100000, "2026-12-01");
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(savings))).andExpect(status().isOk());
		String id = api.read(api.call(HttpMethod.POST, "/reserve/moves", move("WITHDRAWAL", 100, savings, null, "2026-12-02")), "/transactionId");

		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("amountCents", 5000)).andExpect(status().isOk());

		api.call(HttpMethod.GET, "/reserve/movements").andExpect(jsonPath("$[0].cents").value(-5000))
			.andExpect(jsonPath("$[0].reserveKind").value("WITHDRAWAL"));
	}

	@Test
	void savesTheReserveTogetherWithAnAccountOfItsOwnAndRollsEverythingBackOnFailure() throws Exception {
		ApiTestSupport api = user();
		String existing = account(api, "Poupança");
		today(TODAY);
		Map<String, Object> account = new java.util.HashMap<>();
		account.put("name", "  Cofrinho  ");
		account.put("institution", "Nubank");
		account.put("color", "129e3f");
		account.put("balanceCents", 120000);

		Map<String, Object> bad = reserve(0, List.of(existing));
		api.call(HttpMethod.POST, "/reserve/with-account", Map.of("reserve", bad, "account", account)).andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/accounts").andExpect(jsonPath("$.length()").value(1));
		api.call(HttpMethod.GET, "/reserve").andExpect(status().isNotFound());

		Map<String, Object> negative = new java.util.HashMap<>(account);
		negative.put("balanceCents", -1);
		api.call(HttpMethod.POST, "/reserve/with-account", Map.of("reserve", reserve(25000, List.of(existing)), "account", negative))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.errors[0].field").value("account.balanceCents"));

		String accountId = api.read(api.call(HttpMethod.POST, "/reserve/with-account",
			Map.of("reserve", reserve(25000, List.of(existing)), "account", account)).andExpect(status().isCreated()), "/accountId");

		JsonNode reserve = get(api, "/reserve");
		assertThat(reserve.at("/plan/accountIds").size()).isEqualTo(2);
		assertThat(reserve.get("currentCents").asLong()).isEqualTo(120000);
		JsonNode created = get(api, "/accounts/" + accountId);
		assertThat(created.get("name").asText()).isEqualTo("Cofrinho");
		assertThat(created.get("includeInTotal").asBoolean()).isFalse();
	}

	@Test
	void showsWhatWasSavedAtTheEndOfEachMonthOldestFirstAndTheCurrentMonthUntilToday() throws Exception {
		ApiTestSupport api = user();
		String savings = account(api, "Poupança");
		today("2026-09-10");
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(savings))).andExpect(status().isOk());
		api.call(HttpMethod.POST, "/reserve/moves", move("DEPOSIT", 100, savings, null, "2026-09-10"));
		today("2026-10-20");
		api.call(HttpMethod.POST, "/reserve/moves", move("DEPOSIT", 50, savings, null, "2026-10-15")).andExpect(status().isCreated());
		today(TODAY);

		JsonNode history = get(api, "/reserve/history?months=4");
		assertThat(history.size()).isEqualTo(4);
		assertThat(history.get(0).get("month").asText()).isEqualTo("2026-09");
		assertThat(history.get(3).get("month").asText()).isEqualTo("2026-12");
		assertThat(history.get(0).get("balanceCents").asLong()).isEqualTo(10000);
		assertThat(history.get(1).get("balanceCents").asLong()).isEqualTo(15000);
		assertThat(history.get(3).get("balanceCents").asLong()).isEqualTo(15000);
		api.call(HttpMethod.GET, "/reserve/history?months=0").andExpect(jsonPath("$.length()").value(1));
		api.call(HttpMethod.GET, "/reserve/history?months=9999").andExpect(jsonPath("$.length()").value(120));
	}

	@Test
	void deletingTheReserveKeepsTheTransactionsAndTheAccounts() throws Exception {
		ApiTestSupport api = user();
		String savings = account(api, "Poupança");
		today(TODAY);
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(savings))).andExpect(status().isOk());
		api.call(HttpMethod.POST, "/reserve/moves", move("DEPOSIT", 100, savings, null, "2026-12-02")).andExpect(status().isCreated());

		api.call(HttpMethod.DELETE, "/reserve").andExpect(status().isNoContent());

		api.call(HttpMethod.GET, "/reserve").andExpect(status().isNotFound());
		assertThat(balance(api, savings)).isEqualTo(10000);
		api.call(HttpMethod.GET, "/transactions?start=2026-12-01&end=2026-12-31").andExpect(jsonPath("$.items.length()").value(1));
		// A new reserve starts clean.
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, new ArrayList<>(List.of(savings)))).andExpect(jsonPath("$.plan.celebratedCents").value(0));
	}

	@Test
	void anotherWorkspaceCannotSeeOrChangeThisReserve() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport stranger = user();
		String savings = account(owner, "Poupança");
		String theirs = account(stranger, "Deles");
		today(TODAY);
		owner.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(savings))).andExpect(status().isOk());

		stranger.call(HttpMethod.GET, "/reserve").andExpect(status().isNotFound());
		stranger.call(HttpMethod.GET, "/reserve/movements").andExpect(jsonPath("$.length()").value(0));
		stranger.call(HttpMethod.GET, "/reserve/history").andExpect(jsonPath("$.length()").value(0));
		stranger.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(savings))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Conta não encontrada."));
		stranger.call(HttpMethod.POST, "/reserve/moves", move("DEPOSIT", 10, savings, null, "2026-12-02")).andExpect(status().isBadRequest());
		stranger.call(HttpMethod.POST, "/reserve/moves", move("DEPOSIT", 10, theirs, null, "2026-12-02")).andExpect(status().isBadRequest());
		stranger.call(HttpMethod.POST, "/reserve/yield", Map.of("accountId", savings, "amountCents", 10)).andExpect(status().isBadRequest());
		stranger.call(HttpMethod.POST, "/reserve/celebrations", Map.of("cents", 900000)).andExpect(status().isNoContent());
		stranger.call(HttpMethod.DELETE, "/reserve").andExpect(status().isNoContent());

		owner.call(HttpMethod.GET, "/reserve").andExpect(status().isOk()).andExpect(jsonPath("$.plan.celebratedCents").value(0))
			.andExpect(jsonPath("$.plan.accountIds.length()").value(1));
	}

}
