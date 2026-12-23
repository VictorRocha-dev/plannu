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
import java.util.stream.LongStream;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * Port of web/test/budget-server.test.ts: the plan, its months, the place of an expense and the figures of a month.
 */
class BudgetEndpointTests extends PlanningTestBase {

	private static final String MONTH = "2026-12";
	private static final String UNKNOWN = "00000000-0000-0000-0000-000000000999";

	private JsonNode get(ApiTestSupport api, String path) throws Exception {
		return json.readTree(api.call(HttpMethod.GET, path).andReturn().getResponse().getContentAsString());
	}

	private static List<Long> cents(long... reais) {
		return LongStream.of(reais).map(r -> r * 100).boxed().toList();
	}

	/** Used by each part, then "Livre", then the spending in no part. */
	private List<Long> used(ApiTestSupport api, String month) throws Exception {
		JsonNode figures = get(api, "/budget/months/" + month);
		List<Long> used = new ArrayList<>();
		figures.get("parts").forEach(part -> used.add(part.get("usedCents").asLong()));
		used.add(figures.at("/free/usedCents").asLong());
		used.add(figures.get("unplacedCents").asLong());
		return used;
	}

	/** The total and the limit of each part in a month. */
	private List<Long> limits(ApiTestSupport api, String month) throws Exception {
		JsonNode figures = get(api, "/budget/months/" + month);
		List<Long> limits = new ArrayList<>();
		limits.add(figures.get("totalCents").asLong());
		figures.get("parts").forEach(part -> limits.add(part.get("limitCents").asLong()));
		return limits;
	}

	private boolean adjusted(ApiTestSupport api, String month) throws Exception {
		return get(api, "/budget/months/" + month).get("adjusted").asBoolean();
	}

	private List<String> placesOf(ApiTestSupport api, List<String> ids) throws Exception {
		List<String> places = new ArrayList<>();
		for (String id : ids) {
			JsonNode budget = get(api, "/transactions/" + id).at("/transaction/budget");
			places.add(budget.isNull() || budget.isMissingNode() ? "none" : budget.asText());
		}
		return places;
	}

	private long listTotal(ApiTestSupport api, String place) throws Exception {
		long total = 0;
		for (JsonNode row : get(api, "/transactions/budget-place?month=" + MONTH + "&place=" + place)) {
			total += Math.abs(row.get("amountCents").asLong());
		}
		return total;
	}

	private List<String> installments(ApiTestSupport api, String card, String place) throws Exception {
		Map<String, Object> body = cardExpense(card, "Compra", 30000, "2026-11-20");
		body.put("budget", place);
		body.put("repeat", Map.of("mode", "INSTALLMENT", "count", 3, "periodicity", "MONTHLY"));
		JsonNode rows = json.readTree(api.call(HttpMethod.POST, "/transactions", body).andReturn().getResponse().getContentAsString());
		List<String> ids = new ArrayList<>();
		rows.forEach(row -> ids.add(row.get("id").asText()));
		return ids;
	}

	@Test
	void hasNoBudgetUntilItIsCreated() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/budget").andExpect(status().isNotFound());
		api.call(HttpMethod.GET, "/budget/months/" + MONTH).andExpect(status().isNotFound());
		api.call(HttpMethod.GET, "/budget/last-places").andExpect(jsonPath("$.length()").value(0));
		api.call(HttpMethod.GET, "/budget/usual-income").andExpect(status().isNoContent());
		api.call(HttpMethod.GET, "/transactions/budget-place?month=" + MONTH + "&place=none").andExpect(jsonPath("$.length()").value(0));
		api.call(HttpMethod.DELETE, "/budget").andExpect(status().isNoContent());
		api.call(HttpMethod.PUT, "/budget/months/" + MONTH, Map.of("totalCents", 100, "amounts", Map.of()))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Crie o orçamento primeiro."));
	}

	@Test
	void createsThePartsInOrderWithTrimmedNames() throws Exception {
		ApiTestSupport api = user();
		Map<String, Object> body = standardBudget();
		@SuppressWarnings("unchecked")
		List<Map<String, Object>> parts = (List<Map<String, Object>>) body.get("parts");
		parts.forEach(p -> p.put("name", " " + p.get("name") + " "));

		api.call(HttpMethod.PUT, "/budget", body).andExpect(status().isOk())
			.andExpect(jsonPath("$.totalCents").value(880000))
			.andExpect(jsonPath("$.parts.length()").value(3))
			.andExpect(jsonPath("$.parts[0].name").value("Contas fixas"))
			.andExpect(jsonPath("$.parts[2].kind").value("SAVING"));
		api.call(HttpMethod.GET, "/budget").andExpect(jsonPath("$.parts[2].name").value("Guardar"));
	}

	@Test
	@SuppressWarnings("unchecked")
	void keepsTheIdsOfThePartsOnAnEditAlsoInAnotherOrderAndLeavesInNoPartTheExpensesOfARemovedOne() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		List<String> ids = saveBudget(api, standardBudget());
		tx(api, placed(account, 100, "2026-12-05", ids.get(1)));
		tx(api, placed(account, 50, "2026-12-05", ids.get(0)));

		List<Map<String, Object>> edited = parts(part("Dia a dia", 2000, "SPENDING", "e8632c"), part("Casa", 4000));
		edited.get(0).put("id", ids.get(1));
		api.call(HttpMethod.PUT, "/budget", budget(9000, edited)).andExpect(status().isOk())
			.andExpect(jsonPath("$.parts[0].id").value(ids.get(1)))
			.andExpect(jsonPath("$.parts[1].name").value("Casa"));

		// "Contas fixas" and "Guardar" were left out: the 50 goes to no part; "Dia a dia" keeps its 100.
		assertThat(used(api, MONTH)).isEqualTo(cents(100, 0, 0, 50));
	}

	@Test
	void rejectsInvalidBudgetsAndChangesNothing() throws Exception {
		ApiTestSupport api = user();
		Map<String, Map<String, Object>> invalid = new LinkedHashMap<>();
		invalid.put("Informe o valor que você quer organizar.", budget(0, parts(part("Casa", 100))));
		invalid.put("Crie pelo menos uma parte.", budget(8800, parts()));
		invalid.put("As partes somam mais do que o valor do mês.", budget(67, parts(part("Casa", 40), part("Lazer", 40, "SPENDING", "e8632c"))));
		invalid.put("Informe o valor de cada parte.", budget(8800, parts(part("Casa", 100), part("Lazer", 0))));
		invalid.put("Dê um nome para cada parte.", budget(8800, parts(part("  ", 100))));
		invalid.put("Use nomes de até 30 letras.", budget(8800, parts(part("a".repeat(31), 100))));
		invalid.put("Duas partes estão com o mesmo nome.", budget(8800, parts(part("Casa", 100), part(" casa ", 100))));
		invalid.put("“Livre” já é o nome do que sobra. Escolha outro.", budget(8800, parts(part(" LIVRE ", 100))));
		invalid.put("Cor inválida.", budget(8800, parts(part("Casa", 100, "SPENDING", "ffffff"))));
		invalid.put("Só uma parte pode ser para guardar.", budget(8800, parts(part("Guardar", 100, "SAVING", "5468dc"),
			part("Investir", 100, "SAVING", "e8632c"))));

		for (var entry : invalid.entrySet()) {
			api.call(HttpMethod.PUT, "/budget", entry.getValue()).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.detail").value(entry.getKey()));
		}
		api.call(HttpMethod.GET, "/budget").andExpect(status().isNotFound());

		List<String> ids = saveBudget(api, standardBudget());
		for (var entry : invalid.entrySet()) {
			api.call(HttpMethod.PUT, "/budget", entry.getValue()).andExpect(status().isBadRequest());
		}
		Map<String, Object> unknown = budget(8800, parts(part("Casa", 100)));
		@SuppressWarnings("unchecked")
		List<Map<String, Object>> unknownParts = (List<Map<String, Object>>) unknown.get("parts");
		unknownParts.get(0).put("id", UNKNOWN);
		api.call(HttpMethod.PUT, "/budget", unknown).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Parte não encontrada."));
		api.call(HttpMethod.PUT, "/budget", "{\"parts\": []}").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/budget").andExpect(jsonPath("$.parts.length()").value(3)).andExpect(jsonPath("$.parts[0].id").value(ids.get(0)));
	}

	@Test
	void keepsThePastMonthsOnTheOldPlanAndFollowsTheNewPlanFromThisMonthOn() throws Exception {
		ApiTestSupport api = user();
		today("2026-10-05");
		List<String> ids = saveBudget(api, standardBudget());
		today(TODAY);
		api.call(HttpMethod.PUT, "/budget/months/" + MONTH, Map.of("totalCents", 950000, "amounts", Map.of(ids.get(0), 500000)))
			.andExpect(status().isOk());
		api.call(HttpMethod.PUT, "/budget/months/2026-11", Map.of("totalCents", 950000, "amounts", Map.of(ids.get(0), 500000)))
			.andExpect(status().isOk());

		JsonNode plan = get(api, "/budget");
		long[] amounts = {4500, 2000, 1000};
		List<Map<String, Object>> edited = new ArrayList<>();
		for (int i = 0; i < 3; i++) {
			JsonNode old = plan.at("/parts/" + i);
			Map<String, Object> part = part(old.get("name").asText(), amounts[i], old.get("kind").asText(), old.get("color").asText());
			part.put("id", old.get("id").asText());
			edited.add(part);
		}
		api.call(HttpMethod.PUT, "/budget", budget(10000, edited)).andExpect(status().isOk());

		// October had no month values of its own: it keeps the plan it had. November keeps its own values.
		assertThat(limits(api, "2026-10")).isEqualTo(cents(8800, 4000, 2000, 800));
		assertThat(adjusted(api, "2026-10")).isTrue();
		assertThat(limits(api, "2026-11")).isEqualTo(cents(9500, 5000, 2000, 800));
		// This month and the next follow the new plan, and the own values of this month were dropped.
		assertThat(limits(api, MONTH)).isEqualTo(cents(10000, 4500, 2000, 1000));
		assertThat(adjusted(api, MONTH)).isFalse();
		assertThat(limits(api, "2027-01")).isEqualTo(cents(10000, 4500, 2000, 1000));
	}

	@Test
	void theExpenseIsStoredInASingleExpenseInInstallmentsAndInAFixedSeries() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		String card = card(api, 4, 10, 500000);
		List<String> ids = saveBudget(api, standardBudget());

		tx(api, placed(account, 10, "2026-12-05", ids.get(1)));
		tx(api, placed(account, 20, "2026-12-05", "free"));
		tx(api, placed(account, 40, "2026-12-05", null));
		tx(api, expense(account, "Sem campo", 8000, "2026-12-05"));
		assertThat(used(api, MONTH)).isEqualTo(cents(0, 10, 0, 20, 120));

		List<String> rows = installments(api, card, ids.get(0));
		assertThat(placesOf(api, rows)).containsOnly(ids.get(0));

		Map<String, Object> fixed = placed(account, 100, "2026-12-06", ids.get(0));
		fixed.put("repeat", Map.of("mode", "FIXED", "periodicity", "MONTHLY"));
		JsonNode created = json.readTree(api.call(HttpMethod.POST, "/transactions", fixed).andReturn().getResponse().getContentAsString());
		assertThat(created.size()).isGreaterThan(1);
		created.forEach(row -> assertThat(row.get("budget").asText()).isEqualTo(ids.get(0)));
	}

	@Test
	void theExpenseIsIgnoredInAnIncomeAndInATransfer() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		String savings = account(api, "Poupança");
		List<String> ids = saveBudget(api, standardBudget());

		Map<String, Object> income = income(account, "Salário", 500000, "2026-12-05");
		income.put("budget", ids.get(0));
		String incomeId = tx(api, income);
		Map<String, Object> transfer = expense(account, "Guardar", 1000, "2026-12-05");
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", savings);
		transfer.put("budget", "free");
		String transferId = tx(api, transfer);

		assertThat(placesOf(api, List.of(incomeId, transferId))).containsExactly("none", "none");
	}

	@Test
	void anUnknownPartIsRefusedAndNothingIsCreated() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		String card = card(api, 4, 10, 500000);
		saveBudget(api, standardBudget());

		api.call(HttpMethod.POST, "/transactions", placed(account, 10, "2026-12-05", UNKNOWN)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("budget"))
			.andExpect(jsonPath("$.detail").value("Parte do orçamento não encontrada."));
		Map<String, Object> series = cardExpense(card, "Compra", 30000, "2026-11-20");
		series.put("budget", UNKNOWN);
		series.put("repeat", Map.of("mode", "INSTALLMENT", "count", 3, "periodicity", "MONTHLY"));
		api.call(HttpMethod.POST, "/transactions", series).andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/transactions", placed(account, 10, "2026-12-05", "garbage")).andExpect(status().isBadRequest());

		api.call(HttpMethod.GET, "/transactions?start=2026-01-01&end=2027-12-31").andExpect(jsonPath("$.items.length()").value(0));
	}

	@Test
	void theExpenseChangesInOneInstallmentInTheNextOnesAndInTheWholeSeries() throws Exception {
		ApiTestSupport api = user();
		String card = card(api, 4, 10, 500000);
		List<String> parts = saveBudget(api, standardBudget());
		List<String> rows = installments(api, card, parts.get(1));
		String second = rows.get(1);

		api.call(HttpMethod.PATCH, "/transactions/" + second, Map.of("budget", parts.get(0))).andExpect(status().isOk());
		assertThat(placesOf(api, rows)).containsExactly(parts.get(1), parts.get(0), parts.get(1));

		api.call(HttpMethod.PATCH, "/transactions/" + second + "?scope=FUTURE", "{\"budget\": \"free\"}").andExpect(status().isOk());
		assertThat(placesOf(api, rows)).containsExactly(parts.get(1), "free", "free");
		api.call(HttpMethod.PATCH, "/transactions/" + second + "?scope=FUTURE", "{\"budget\": null}").andExpect(status().isOk());
		assertThat(placesOf(api, rows)).containsExactly(parts.get(1), "none", "none");

		api.call(HttpMethod.PATCH, "/transactions/" + second + "?scope=ALL", Map.of("budget", parts.get(0))).andExpect(status().isOk());
		assertThat(placesOf(api, rows)).containsOnly(parts.get(0));

		// Not mentioning it leaves it alone; an unknown part or a bad value changes nothing at all.
		api.call(HttpMethod.PATCH, "/transactions/" + second + "?scope=ALL", Map.of("description", "Outra")).andExpect(status().isOk());
		assertThat(placesOf(api, rows)).containsOnly(parts.get(0));
		api.call(HttpMethod.PATCH, "/transactions/" + rows.get(0) + "?scope=ALL", Map.of("description", "X", "budget", UNKNOWN))
			.andExpect(status().isBadRequest());
		api.call(HttpMethod.PATCH, "/transactions/" + rows.get(0), Map.of("budget", 12)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("budget"));
		api.call(HttpMethod.GET, "/transactions/" + rows.get(0)).andExpect(jsonPath("$.transaction.description").value("Outra"));
	}

	@Test
	void anEditOfAnIncomeOrATransferIgnoresTheField() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		String savings = account(api, "Poupança");
		List<String> parts = saveBudget(api, standardBudget());
		String income = tx(api, income(account, "Salário", 500000, "2026-12-05"));
		Map<String, Object> transferBody = expense(account, "Guardar", 1000, "2026-12-05");
		transferBody.put("kind", "TRANSFER");
		transferBody.put("toAccountId", savings);
		String transfer = tx(api, transferBody);

		for (String id : List.of(income, transfer)) {
			api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("budget", UNKNOWN)).andExpect(status().isOk());
			api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("budget", parts.get(0))).andExpect(status().isOk());
		}
		assertThat(placesOf(api, List.of(income, transfer))).containsExactly("none", "none");
	}

	@Test
	void theSelectionChangesOnlyTheExpensesAndAnUnknownPartChangesNothing() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		List<String> parts = saveBudget(api, standardBudget());
		String first = tx(api, placed(account, 10, "2026-12-05", null));
		String second = tx(api, placed(account, 20, "2026-12-05", "free"));
		String income = tx(api, income(account, "Salário", 500000, "2026-12-05"));
		String other = tx(api, placed(account, 30, "2026-12-05", parts.get(1)));

		Map<String, Object> set = new java.util.HashMap<>();
		set.put("ids", List.of(first, second, income));
		set.put("operation", "SET_BUDGET");
		set.put("budget", parts.get(0));
		api.call(HttpMethod.POST, "/transactions/bulk", set).andExpect(status().isOk());
		assertThat(placesOf(api, List.of(first, second, income, other))).containsExactly(parts.get(0), parts.get(0), "none", parts.get(1));

		set.put("budget", null);
		api.call(HttpMethod.POST, "/transactions/bulk", set).andExpect(status().isOk());
		assertThat(placesOf(api, List.of(first, second, other))).containsExactly("none", "none", parts.get(1));

		set.put("budget", UNKNOWN);
		api.call(HttpMethod.POST, "/transactions/bulk", set).andExpect(status().isBadRequest());
		assertThat(placesOf(api, List.of(first, other))).containsExactly("none", parts.get(1));
	}

	@Test
	void aCopyKeepsThePlace() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		List<String> parts = saveBudget(api, standardBudget());
		String placed = tx(api, placed(account, 10, "2026-12-05", parts.get(1)));
		String free = tx(api, placed(account, 20, "2026-12-05", "free"));

		for (String id : List.of(placed, free)) {
			api.call(HttpMethod.POST, "/transactions/" + id + "/duplicates").andExpect(status().isCreated());
		}

		assertThat(used(api, MONTH)).isEqualTo(cents(0, 20, 0, 40, 0));
	}

	@Test
	void countsEachInstallmentInItsOwnMonthAndTheCardPurchaseInTheMonthItWasMade() throws Exception {
		ApiTestSupport api = user();
		String card = card(api, 4, 10, 500000);
		List<String> parts = saveBudget(api, standardBudget());
		installments(api, card, parts.get(0));
		Map<String, Object> purchase = cardExpense(card, "Compra", 25000, "2026-12-20");
		purchase.put("budget", parts.get(1));
		tx(api, purchase);

		assertThat(used(api, "2026-11")).isEqualTo(cents(100, 0, 0, 0, 0));
		assertThat(used(api, "2026-12")).isEqualTo(cents(100, 250, 0, 0, 0));
		assertThat(used(api, "2027-01")).isEqualTo(cents(100, 0, 0, 0, 0));
		assertThat(used(api, "2027-02")).isEqualTo(cents(0, 0, 0, 0, 0));
	}

	@Test
	void doesNotTakeAsSpendingABillPaymentATransferAnAdjustmentOrAWithdrawalOfTheReserve() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		String savings = account(api, "Poupança");
		String card = card(api, 4, 10, 500000);
		saveBudget(api, standardBudget());
		tx(api, cardExpense(card, "Compra", 10000, "2026-12-01"));
		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2026-12/payments",
			Map.of("accountId", account, "amountCents", 10000, "date", "2026-12-08")).andExpect(status().isCreated());
		Map<String, Object> transfer = expense(account, "Guardar", 2000, "2026-12-05");
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", account(api, "Outra"));
		tx(api, transfer);
		balanceOf(api, account, 777700, "2026-12-06");
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(savings))).andExpect(status().isOk());
		balanceOf(api, savings, 500000, "2026-12-07");
		api.call(HttpMethod.POST, "/reserve/moves", Map.of("kind", "WITHDRAWAL", "amountCents", 10000, "accountId", savings,
			"date", "2026-12-09")).andExpect(status().isCreated());

		assertThat(used(api, MONTH)).isEqualTo(cents(0, 0, 0, 0, 100));
	}

	@Test
	void keepsABillNotPaidYetOutOfTheUsedAndCountsItAsPending() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		List<String> parts = saveBudget(api, standardBudget());
		Map<String, Object> bill = placed(account, 15, "2026-12-10", parts.get(0));
		bill.put("paid", false);
		tx(api, bill);
		tx(api, placed(account, 2, "2026-12-10", parts.get(0)));

		api.call(HttpMethod.GET, "/budget/months/" + MONTH).andExpect(jsonPath("$.parts[0].usedCents").value(200))
			.andExpect(jsonPath("$.parts[0].pendingCents").value(1500));
	}

	@Test
	void fillsTheSavingPartWithTheDepositsOfTheReserveAndTheExpensesPlacedInIt() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		String savings = account(api, "Poupança");
		String vault = account(api, "Cofre");
		List<String> parts = saveBudget(api, standardBudget());
		balanceOf(api, account, 500000, "2026-12-01");
		api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(savings, vault))).andExpect(status().isOk());

		tx(api, placed(account, 60, "2026-12-05", parts.get(2)));
		api.call(HttpMethod.POST, "/reserve/moves", Map.of("kind", "DEPOSIT", "amountCents", 5000, "accountId", savings,
			"date", "2026-12-06")).andExpect(status().isCreated());
		api.call(HttpMethod.POST, "/reserve/moves", Map.of("kind", "DEPOSIT", "amountCents", 20000, "accountId", savings,
			"otherAccountId", account, "date", "2026-12-06")).andExpect(status().isCreated());
		// Between two accounts of the reserve, and not paid yet: neither is money saved.
		Map<String, Object> between = expense(savings, "Entre", 3000, "2026-12-07");
		between.put("kind", "TRANSFER");
		between.put("toAccountId", vault);
		tx(api, between);
		Map<String, Object> unpaid = expense(account, "Guardar depois", 9000, "2026-12-08");
		unpaid.put("kind", "TRANSFER");
		unpaid.put("toAccountId", savings);
		unpaid.put("paid", false);
		tx(api, unpaid);

		// 60 expense + 50 deposit from outside + 200 transfer from the checking account.
		api.call(HttpMethod.GET, "/budget/months/" + MONTH).andExpect(jsonPath("$.parts[2].usedCents").value(31000));
		assertThat(listTotal(api, parts.get(2))).isEqualTo(31000);
	}

	@Test
	void listsWhatEachPlaceShowsAndRefusesAnUnknownPlaceOrMonth() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		List<String> parts = saveBudget(api, standardBudget());
		String first = tx(api, placed(account, 1, "2026-12-03", parts.get(1)));
		String newest = tx(api, placed(account, 2, "2026-12-09", parts.get(1)));
		tx(api, placed(account, 35, "2026-12-05", "free"));
		tx(api, placed(account, 500, "2026-12-05", null));
		tx(api, placed(account, 999, "2026-11-30", parts.get(1)));

		JsonNode rows = get(api, "/transactions/budget-place?month=" + MONTH + "&place=" + parts.get(1));
		assertThat(rows.size()).isEqualTo(2);
		assertThat(List.of(rows.get(0).get("id").asText(), rows.get(1).get("id").asText())).containsExactly(newest, first);
		assertThat(listTotal(api, "free")).isEqualTo(3500);
		assertThat(listTotal(api, "none")).isEqualTo(50000);

		api.call(HttpMethod.GET, "/transactions/budget-place?month=" + MONTH + "&place=" + UNKNOWN).andExpect(status().isNotFound());
		api.call(HttpMethod.GET, "/transactions/budget-place?month=" + MONTH + "&place=garbage").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/transactions/budget-place?month=2026-13&place=free").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Mês inválido."));
	}

	@Test
	void remembersThePlaceOfTheNewestPlacedExpenseOfEachCategory() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		String food = api.create("/categories", Map.of("name", "Alimentação", "kind", "EXPENSE", "color", "129e3f", "icon", "home"));
		String gifts = api.create("/categories", Map.of("name", "Presentes", "kind", "EXPENSE", "color", "129e3f", "icon", "home"));
		List<String> parts = saveBudget(api, standardBudget());

		Map<String, Object> older = placed(account, 10, "2026-12-05", parts.get(0));
		older.put("categoryId", food);
		tx(api, older);
		Map<String, Object> newer = placed(account, 10, "2026-12-06", parts.get(1));
		newer.put("categoryId", food);
		tx(api, newer);
		// With no place it says nothing about the category.
		Map<String, Object> noPlace = placed(account, 10, "2026-12-07", null);
		noPlace.put("categoryId", food);
		tx(api, noPlace);
		Map<String, Object> freeGifts = placed(account, 10, "2026-12-05", "free");
		freeGifts.put("categoryId", gifts);
		tx(api, freeGifts);

		JsonNode places = get(api, "/budget/last-places");
		assertThat(places.size()).isEqualTo(2);
		assertThat(places.get(food).asText()).isEqualTo(parts.get(1));
		assertThat(places.get(gifts).asText()).isEqualTo("free");
	}

	@Test
	void theUsualIncomeIsTheAverageOfTheMonthsWithIncomeInWholeHundredReais() throws Exception {
		ApiTestSupport api = user();
		today(TODAY);
		String account = account(api, "Corrente");
		String card = card(api, 4, 10, 500000);
		tx(api, income(account, "Salário", 500000, "2026-12-01"));
		api.call(HttpMethod.GET, "/budget/usual-income").andExpect(status().isNoContent());

		tx(api, income(account, "Salário", 508000, "2026-06-01"));
		tx(api, income(account, "Salário", 400000, "2026-09-05"));
		tx(api, income(account, "Bônus", 150000, "2026-09-20"));
		tx(api, income(account, "Salário", 600000, "2026-11-30"));
		// Too old, not received yet and a refund on the card.
		tx(api, income(account, "Antigo", 999900, "2026-05-31"));
		Map<String, Object> notYet = income(account, "Futuro", 80000, "2026-11-10");
		notYet.put("paid", false);
		tx(api, notYet);
		Map<String, Object> refund = income(null, "Estorno", 90000, "2026-11-10");
		refund.remove("accountId");
		refund.put("cardId", card);
		tx(api, refund);

		// 16.580 in three months is 5.526,66, rounded down to whole hundreds.
		api.call(HttpMethod.GET, "/budget/usual-income").andExpect(status().isOk())
			.andExpect(jsonPath("$.cents").value(550000)).andExpect(jsonPath("$.months").value(3));
	}

	@Test
	void changesOneMonthOnlyAndGoesBackToThePlan() throws Exception {
		ApiTestSupport api = user();
		List<String> ids = saveBudget(api, standardBudget());

		api.call(HttpMethod.PUT, "/budget/months/" + MONTH, Map.of("totalCents", 950000, "amounts", Map.of(ids.get(0), 500000, ids.get(2), 0)))
			.andExpect(status().isOk()).andExpect(jsonPath("$.adjusted").value(true)).andExpect(jsonPath("$.month").value(MONTH))
			.andExpect(jsonPath("$.free.limitCents").value(250000));
		assertThat(limits(api, MONTH)).isEqualTo(cents(9500, 5000, 2000, 0));
		assertThat(limits(api, "2027-01")).isEqualTo(cents(8800, 4000, 2000, 800));
		assertThat(adjusted(api, "2027-01")).isFalse();

		api.call(HttpMethod.DELETE, "/budget/months/" + MONTH).andExpect(status().isNoContent());
		assertThat(limits(api, MONTH)).isEqualTo(cents(8800, 4000, 2000, 800));
		assertThat(adjusted(api, MONTH)).isFalse();
		api.call(HttpMethod.DELETE, "/budget/months/" + MONTH).andExpect(status().isNoContent());
	}

	@Test
	void rejectsInvalidMonthValuesAndKeepsTheOnesItHad() throws Exception {
		ApiTestSupport api = user();
		List<String> ids = saveBudget(api, standardBudget());
		api.call(HttpMethod.PUT, "/budget/months/" + MONTH, Map.of("totalCents", 950000, "amounts", Map.of())).andExpect(status().isOk());

		api.call(HttpMethod.PUT, "/budget/months/2026-13", Map.of("totalCents", 1, "amounts", Map.of())).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Mês inválido."));
		api.call(HttpMethod.DELETE, "/budget/months/nope").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/budget/months/nope").andExpect(status().isBadRequest());
		api.call(HttpMethod.PUT, "/budget/months/" + MONTH, Map.of("totalCents", 0, "amounts", Map.of())).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Informe o valor deste mês."));
		api.call(HttpMethod.PUT, "/budget/months/" + MONTH, Map.of("totalCents", 950000, "amounts", Map.of(ids.get(0), -1)))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Informe o valor de cada parte."));
		// 6.701 + 2.000 + 800 is one real above 9.500.
		api.call(HttpMethod.PUT, "/budget/months/" + MONTH, Map.of("totalCents", 950000, "amounts", Map.of(ids.get(0), 670100)))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("As partes somam mais do que o valor do mês."));
		api.call(HttpMethod.PUT, "/budget/months/" + MONTH, "{\"totalCents\": 5}").andExpect(status().isBadRequest());

		assertThat(limits(api, MONTH)).isEqualTo(cents(9500, 4000, 2000, 800));
		assertThat(adjusted(api, MONTH)).isTrue();
	}

	@Test
	void deletingTheBudgetKeepsTheTransactionsInNoPartAndLetsANewBudgetStartClean() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		today("2026-10-05");
		List<String> ids = saveBudget(api, standardBudget());
		String placed = tx(api, placed(account, 50, "2026-12-05", ids.get(0)));
		String free = tx(api, placed(account, 20, "2026-12-05", "free"));
		api.call(HttpMethod.PUT, "/budget/months/2026-11", Map.of("totalCents", 950000, "amounts", Map.of())).andExpect(status().isOk());

		api.call(HttpMethod.DELETE, "/budget").andExpect(status().isNoContent());

		api.call(HttpMethod.GET, "/budget").andExpect(status().isNotFound());
		api.call(HttpMethod.GET, "/budget/last-places").andExpect(jsonPath("$.length()").value(0));
		assertThat(placesOf(api, List.of(placed, free))).containsExactly("none", "none");

		saveBudget(api, standardBudget());
		assertThat(limits(api, "2026-11")).isEqualTo(cents(8800, 4000, 2000, 800));
		assertThat(adjusted(api, "2026-11")).isFalse();
	}

	@Test
	void deletingACategoryWithMoveToKeepsTheBudgetPlaceOfItsTransactions() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		String old = api.create("/categories", Map.of("name", "Antiga", "kind", "EXPENSE", "color", "129e3f", "icon", "home"));
		String target = api.create("/categories", Map.of("name", "Nova", "kind", "EXPENSE", "color", "129e3f", "icon", "home"));
		List<String> parts = saveBudget(api, standardBudget());
		Map<String, Object> body = placed(account, 70, "2026-12-05", parts.get(1));
		body.put("categoryId", old);
		String id = tx(api, body);
		Map<String, Object> free = placed(account, 30, "2026-12-06", "free");
		free.put("categoryId", old);
		tx(api, free);

		api.call(HttpMethod.DELETE, "/categories/" + old + "?moveTo=" + target).andExpect(status().isNoContent());

		api.call(HttpMethod.GET, "/transactions/" + id).andExpect(jsonPath("$.transaction.categoryId").value(target))
			.andExpect(jsonPath("$.transaction.budget").value(parts.get(1)));
		assertThat(used(api, MONTH)).isEqualTo(cents(0, 70, 0, 30, 0));
		JsonNode last = get(api, "/budget/last-places");
		assertThat(last.get(target).asText()).isEqualTo("free");
		assertThat(last.has(old)).isFalse();

		// Without a destination the transactions lose the category, not the place.
		api.call(HttpMethod.DELETE, "/categories/" + target).andExpect(status().isNoContent());
		api.call(HttpMethod.GET, "/transactions/" + id).andExpect(jsonPath("$.transaction.budget").value(parts.get(1)));
		assertThat(used(api, MONTH)).isEqualTo(cents(0, 70, 0, 30, 0));
	}

	@Test
	void anotherWorkspaceCannotSeeOrChangeThisBudgetNorUsePlaceOfIt() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport stranger = user();
		String account = account(stranger, "Dela");
		List<String> ids = saveBudget(owner, standardBudget());

		stranger.call(HttpMethod.GET, "/budget").andExpect(status().isNotFound());
		stranger.call(HttpMethod.GET, "/budget/months/" + MONTH).andExpect(status().isNotFound());
		stranger.call(HttpMethod.GET, "/transactions/budget-place?month=" + MONTH + "&place=" + ids.get(0))
			.andExpect(jsonPath("$.length()").value(0));
		saveBudget(stranger, standardBudget());
		stranger.call(HttpMethod.GET, "/transactions/budget-place?month=" + MONTH + "&place=" + ids.get(0)).andExpect(status().isNotFound());
		stranger.call(HttpMethod.POST, "/transactions", placed(account, 10, "2026-12-05", ids.get(0))).andExpect(status().isBadRequest());
		stranger.call(HttpMethod.PUT, "/budget/months/" + MONTH, Map.of("totalCents", 100, "amounts", Map.of(ids.get(0), 100)))
			.andExpect(status().isBadRequest());
		stranger.call(HttpMethod.DELETE, "/budget").andExpect(status().isNoContent());

		owner.call(HttpMethod.GET, "/budget").andExpect(status().isOk()).andExpect(jsonPath("$.parts.length()").value(3));
	}

}
