package com.yelvo.plannu.reports.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.reports.internal.ReportsFixture;
import com.yelvo.plannu.reports.internal.ReportsTestBase;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * "commitments from the database" and "commitments" of web/test/report-insights.test.ts. A series of the API is always
 * of two or more equal rows, so the cases that needed rows of different values use several series.
 */
class CommitmentEndpointTests extends ReportsTestBase {

	private ReportsFixture f;
	private ApiTestSupport api;

	@BeforeEach
	void arrange() throws Exception {
		f = new ReportsFixture(user());
		api = f.api;
	}

	private JsonNode commitments(String month) throws Exception {
		return json(api, "/reports/commitments?month=" + month);
	}

	private static List<Long> column(JsonNode months, String field, int count) {
		List<Long> values = new ArrayList<>();
		for (int i = 0; i < count; i++) {
			values.add(months.get(i).get(field).asLong());
		}
		return values;
	}

	private static List<String> keys(JsonNode list, String field) {
		List<String> values = new ArrayList<>();
		list.forEach(item -> values.add(item.get(field).asText()));
		return values;
	}

	@Test
	void countsCardItemsInTheMonthOfTheBillAndAccountItemsOnTheirDate() throws Exception {
		// Bought after the December closing: bills of January, February and March.
		tx(api, installments(cardExpense(f.card, "Watch", 30000, "2026-12-11"), 3));
		tx(api, installments(expense(f.checking, "Course", 8000, "2026-12-20"), 2));
		JsonNode result = commitments("2026-12");
		assertThat(column(result.get("months"), "installmentsCents", 4)).containsExactly(4000L, 14000L, 10000L, 10000L);
		assertThat(result.get("months")).hasSize(12);
		assertThat(result.at("/months/11/month").asText()).isEqualTo("2027-11");
		JsonNode plans = result.get("plans");
		assertThat(keys(plans, "description")).containsExactly("Course", "Watch");
		assertThat(plans.get(0).get("accountId").asText()).isEqualTo(f.checking);
		assertThat(plans.get(0).get("cardId").isNull()).isTrue();
		assertThat(plans.get(0).get("lastMonth").asText()).isEqualTo("2027-01");
		assertThat(plans.get(1).get("cardId").asText()).isEqualTo(f.card);
		assertThat(plans.get(1).get("lastMonth").asText()).isEqualTo("2027-03");
	}

	@Test
	void dropsAnInstallmentWhoseBillIsPaid() throws Exception {
		tx(api, installments(cardExpense(f.card, "Watch", 30000, "2026-12-11"), 3));
		JsonNode before = commitments("2027-01").get("plans").get(0);
		assertThat(before.get("left").asLong()).isEqualTo(3);
		assertThat(before.get("owedCents").asLong()).isEqualTo(30000);
		api.call(HttpMethod.POST, "/cards/" + f.card + "/invoices/2027-01/payments",
			Map.of("accountId", f.checking, "amountCents", 10000, "date", "2027-01-09"));
		JsonNode result = commitments("2027-01");
		// The months still sum what was paid; the plan only what is left.
		assertThat(column(result.get("months"), "installmentsCents", 3)).containsExactly(10000L, 10000L, 10000L);
		JsonNode plan = result.get("plans").get(0);
		assertThat(plan.get("amountCents").asLong()).isEqualTo(10000);
		assertThat(plan.get("nextNumber").asInt()).isEqualTo(2);
		assertThat(plan.get("count").asInt()).isEqualTo(3);
		assertThat(plan.get("left").asLong()).isEqualTo(2);
		assertThat(plan.get("owedCents").asLong()).isEqualTo(20000);
		assertThat(plan.get("lastMonth").asText()).isEqualTo("2027-03");
	}

	@Test
	void countsPaidItemsInTheMonthButNotInWhatIsLeftToPay() throws Exception {
		Map<String, Object> rent = fixed(expense(f.checking, "Rent", 1000, "2026-12-07"));
		tx(api, rent);
		JsonNode result = commitments("2026-12");
		// The first occurrence is paid, the next ones are not.
		assertThat(result.at("/months/0/fixedCents").asLong()).isEqualTo(1000);
		assertThat(result.at("/months/0/totalCents").asLong()).isEqualTo(1000);
		assertThat(result.at("/fixed/0/nextDate").asText()).isEqualTo("2027-01-07");
		assertThat(result.at("/fixed/0/amountCents").asLong()).isEqualTo(1000);
	}

	@Test
	void ignoresOneOffExpensesTransfersAdjustmentsAndBillPayments() throws Exception {
		tx(api, expense(f.checking, "One", 100, "2026-12-01"));
		Map<String, Object> transfer = new java.util.HashMap<>(fixed(expense(f.checking, "Savings", 200, "2026-12-02")));
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", f.savings);
		tx(api, transfer);
		balanceOf(api, f.checking, 300, "2026-12-03");
		tx(api, cardExpense(f.card, "Card", 400, "2026-12-01"));
		api.call(HttpMethod.POST, "/cards/" + f.card + "/invoices/2026-12/payments",
			Map.of("accountId", f.checking, "amountCents", 400, "date", "2026-12-04"));
		JsonNode result = commitments("2026-12");
		assertThat(column(result.get("months"), "totalCents", 12)).containsOnly(0L);
		assertThat(result.get("plans")).isEmpty();
		assertThat(result.get("fixed")).isEmpty();
	}

	@Test
	void addsUpEveryIncomeOfTheMonthInASeriesOrNot() throws Exception {
		tx(api, income(f.checking, "Once", 500, "2026-12-01"));
		tx(api, fixed(income(f.checking, "Salary", 7000, "2026-12-05")));
		tx(api, installments(income(f.checking, "Sale", 60, "2026-12-09"), 2));
		JsonNode result = commitments("2026-12");
		assertThat(result.at("/months/0/incomeCents").asLong()).isEqualTo(7530);
		assertThat(result.at("/months/0/totalCents").asLong()).isZero();
		assertThat(result.get("plans")).isEmpty();
		assertThat(result.get("fixed")).isEmpty();
	}

	@Test
	void listsTwelveMonthsAcrossTheYearChangeWithZeros() throws Exception {
		tx(api, unpaid(installments(expense(f.checking, "TV", 600, "2027-01-05"), 2)));
		JsonNode months = commitments("2026-12").get("months");
		assertThat(keys(months, "month")).containsExactly("2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05",
			"2027-06", "2027-07", "2027-08", "2027-09", "2027-10", "2027-11");
		assertThat(months.get(0).toString()).isEqualTo(
			"{\"month\":\"2026-12\",\"installmentsCents\":0,\"fixedCents\":0,\"totalCents\":0,\"incomeCents\":0}");
		assertThat(months.get(1).toString()).isEqualTo(
			"{\"month\":\"2027-01\",\"installmentsCents\":300,\"fixedCents\":0,\"totalCents\":300,\"incomeCents\":0}");
	}

	@Test
	void followsPlansPastTheListedMonths() throws Exception {
		tx(api, unpaid(installments(expense(f.checking, "long", 30, "2027-11-10"), 3)));
		tx(api, unpaid(installments(expense(f.checking, "later", 50, "2028-03-10"), 2)));
		JsonNode result = commitments("2026-12");
		assertThat(column(result.get("months"), "installmentsCents", 12).stream().mapToLong(Long::longValue).sum()).isEqualTo(10);
		JsonNode plans = result.get("plans");
		assertThat(keys(plans, "description")).containsExactly("long", "later");
		assertThat(plans.get(0).get("left").asLong()).isEqualTo(3);
		assertThat(plans.get(0).get("owedCents").asLong()).isEqualTo(30);
		assertThat(plans.get(0).get("lastMonth").asText()).isEqualTo("2028-01");
		assertThat(plans.get(1).get("owedCents").asLong()).isEqualTo(50);
		assertThat(plans.get(1).get("lastMonth").asText()).isEqualTo("2028-04");
	}

	@Test
	void ordersPlansByLastMonthThenWhatIsOwedThenDescription() throws Exception {
		tx(api, unpaid(installments(expense(f.checking, "late", 900, "2027-02-01"), 2)));
		tx(api, unpaid(installments(expense(f.checking, "Bola", 100, "2027-01-01"), 2)));
		tx(api, unpaid(installments(expense(f.checking, "Água", 100, "2027-01-20"), 2)));
		tx(api, unpaid(installments(expense(f.checking, "big", 200, "2026-12-30"), 2)));
		assertThat(keys(commitments("2026-12").get("plans"), "description")).containsExactly("big", "Água", "Bola", "late");
	}

	@Test
	void listsEachFixedExpenseOnceFromItsNextDateBiggestFirst() throws Exception {
		String rent = category(api, "Moradia", "EXPENSE");
		tx(api, unpaid(fixed(expense(f.checking, "Luz", 200, "2026-12-08"))));
		tx(api, unpaid(fixed(expense(f.checking, "Água", 200, "2026-12-15"))));
		tx(api, unpaid(fixed(in(expense(f.checking, "Aluguel", 500, "2027-01-05"), rent))));
		JsonNode fixed = commitments("2026-12").get("fixed");
		assertThat(keys(fixed, "description")).containsExactly("Aluguel", "Água", "Luz");
		assertThat(keys(fixed, "nextDate")).containsExactly("2027-01-05", "2026-12-15", "2026-12-08");
		assertThat(fixed.get(0).get("categoryId").asText()).isEqualTo(rent);
		assertThat(fixed.get(0).get("accountId").asText()).isEqualTo(f.checking);
		assertThat(fixed.get(0).get("cardId").isNull()).isTrue();
		// Sixty occurrences each, one entry each.
		assertThat(fixed).hasSize(3);
	}

}
