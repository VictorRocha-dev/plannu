package com.yelvo.plannu.reports.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.reports.internal.ReportsFixture;
import com.yelvo.plannu.reports.internal.ReportsTestBase;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * The "comparing months" block of web/test/report-insights.test.ts. The web's cases that need an expense with a
 * positive sign (a refund) have no counterpart: the API has no such entry.
 */
class ComparisonEndpointTests extends ReportsTestBase {

	private ReportsFixture f;
	private ApiTestSupport api;
	private String parking;
	private String food;
	private String water;

	@BeforeEach
	void arrange() throws Exception {
		f = new ReportsFixture(user());
		api = f.api;
		parking = category(api, "Estacionamento", "EXPENSE", f.car);
		food = category(api, "Comida", "EXPENSE");
		water = category(api, "Água", "EXPENSE");
		// Far from every date of the cases, so no month is "the current one" unless a case asks for it.
		today("2030-01-15");
	}

	private void spend(String date, String category, long cents) throws Exception {
		tx(api, in(expense(f.checking, "x", cents, date), category));
	}

	private void earn(String date, long cents) throws Exception {
		tx(api, in(income(f.checking, "x", cents, date), f.sales));
	}

	private JsonNode compare(String first, String second) throws Exception {
		return json(api, "/reports/comparison?first=" + first + "&second=" + second);
	}

	private static List<String> names(JsonNode list) {
		List<String> names = new ArrayList<>();
		list.forEach(item -> names.add(item.get("name").asText() + "=" + item.get("diffCents").asLong()));
		return names;
	}

	@Test
	void comparesWithTheMonthBeforeAcrossTheYearChange() throws Exception {
		spend("2027-01-31", f.fuel, 250);
		spend("2027-01-01", f.car, 50);
		spend("2026-12-31", f.fuel, 200);
		spend("2026-11-30", f.fuel, 999);
		spend("2027-02-01", f.fuel, 999);
		JsonNode expenses = compare("2026-12", "2027-01").get("expenses");
		assertThat(expenses.get("kind").asText()).isEqualTo("EXPENSE");
		assertThat(expenses.get("nowCents").asLong()).isEqualTo(300);
		assertThat(expenses.get("beforeCents").asLong()).isEqualTo(200);
		assertThat(expenses.get("diffCents").asLong()).isEqualTo(100);
		assertThat(expenses.get("change").asDouble()).isEqualTo(0.5);
		assertThat(expenses.get("down")).isEmpty();
		assertThat(expenses.get("same")).isEmpty();
		JsonNode car = expenses.at("/up/0");
		assertThat(car.get("key").asText()).isEqualTo(f.car);
		assertThat(car.get("name").asText()).isEqualTo("Carro");
		assertThat(car.get("color").asText()).isEqualTo("c5");
		assertThat(car.get("nowCents").asLong()).isEqualTo(300);
		assertThat(car.get("beforeCents").asLong()).isEqualTo(200);
		assertThat(car.get("change").asDouble()).isEqualTo(0.5);
		assertThat(car.at("/children/0").toString()).isEqualTo("{\"key\":\"" + f.car
			+ "\",\"name\":\"Carro\",\"isParent\":true,\"nowCents\":50,\"beforeCents\":0,\"diffCents\":50}");
		assertThat(car.at("/children/1").toString()).isEqualTo("{\"key\":\"" + f.fuel
			+ "\",\"name\":\"Gasolina\",\"isParent\":false,\"nowCents\":250,\"beforeCents\":200,\"diffCents\":50}");
	}

	@Test
	void comparesAnyTwoMonthsInEitherOrderIgnoringTheOnesBetween() throws Exception {
		spend("2025-12-10", food, 100);
		spend("2026-03-10", food, 9999);
		spend("2026-05-10", food, 150);
		JsonNode forward = compare("2025-12", "2026-05").get("expenses");
		assertThat(forward.get("nowCents").asLong()).isEqualTo(150);
		assertThat(forward.get("beforeCents").asLong()).isEqualTo(100);
		assertThat(forward.get("diffCents").asLong()).isEqualTo(50);
		JsonNode backward = compare("2026-05", "2025-12").get("expenses");
		assertThat(backward.get("nowCents").asLong()).isEqualTo(100);
		assertThat(backward.get("diffCents").asLong()).isEqualTo(-50);
	}

	@Test
	void comparesOnlyTheKindAskedForWithoutTransfersAdjustmentsOrBillPayments() throws Exception {
		spend("2026-12-01", food, 10);
		earn("2026-12-01", 300);
		earn("2026-11-01", 400);
		Map<String, Object> transfer = new HashMap<>(expense(f.checking, "Move", 999, "2026-12-02"));
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", f.savings);
		tx(api, in(transfer, food));
		balanceOf(api, f.checking, 123, "2026-12-02");
		JsonNode result = compare("2026-11", "2026-12");
		assertThat(result.at("/expenses/nowCents").asLong()).isEqualTo(10);
		assertThat(result.at("/expenses/beforeCents").asLong()).isZero();
		JsonNode incomes = result.get("incomes");
		assertThat(incomes.get("kind").asText()).isEqualTo("INCOME");
		assertThat(incomes.get("nowCents").asLong()).isEqualTo(300);
		assertThat(incomes.get("beforeCents").asLong()).isEqualTo(400);
		assertThat(incomes.get("diffCents").asLong()).isEqualTo(-100);
		assertThat(incomes.get("change").asDouble()).isEqualTo(-0.25);
		assertThat(incomes.at("/down/0/name").asText()).isEqualTo("Faturamento");
	}

	@Test
	void averagesTheSixMonthsBeforeAndNoMore() throws Exception {
		spend("2026-05-31", food, 99999);
		spend("2026-06-01", food, 500);
		spend("2026-11-30", food, 100);
		spend("2026-12-01", food, 150);
		JsonNode expenses = compare("average", "2026-12").get("expenses");
		assertThat(expenses.get("nowCents").asLong()).isEqualTo(150);
		assertThat(expenses.get("beforeCents").asLong()).isEqualTo(100);
		assertThat(expenses.get("diffCents").asLong()).isEqualTo(50);
		assertThat(expenses.get("change").asDouble()).isEqualTo(0.5);
	}

	@Test
	void dividesAShortHistoryByItsMonthsFromTheFirstRowOfEitherKind() throws Exception {
		// September (income only), October (nothing) and November.
		earn("2026-09-15", 5000);
		spend("2026-11-10", food, 900);
		assertThat(compare("average", "2026-12").at("/expenses/beforeCents").asLong()).isEqualTo(300);
	}

	@Test
	void looksForTheFirstMonthWithRowsOnlyInsideTheSixMonths() throws Exception {
		spend("2026-05-10", food, 700);
		spend("2026-11-10", food, 600);
		assertThat(compare("average", "2026-12").at("/expenses/beforeCents").asLong()).isEqualTo(600);
	}

	@Test
	void hasNothingBeforeWhenThereIsNoHistory() throws Exception {
		spend("2026-12-10", food, 600);
		JsonNode expenses = compare("average", "2026-12").get("expenses");
		assertThat(expenses.get("nowCents").asLong()).isEqualTo(600);
		assertThat(expenses.get("beforeCents").asLong()).isZero();
		assertThat(expenses.get("diffCents").asLong()).isEqualTo(600);
		assertThat(expenses.get("change").isNull()).isTrue();
	}

	@Test
	void roundsTheAveragePerSubcategorySoParentsAndTotalAddUp() throws Exception {
		// Over three months: 100/3 = 33 for each of three, 50/3 = 17. Rounding the sums instead would give 100 and 117.
		spend("2026-09-01", f.fuel, 100);
		spend("2026-10-01", parking, 100);
		spend("2026-11-01", f.car, 100);
		spend("2026-11-01", food, 50);
		JsonNode expenses = compare("average", "2026-12").get("expenses");
		JsonNode down = expenses.get("down");
		assertThat(down).hasSize(2);
		assertThat(down.get(0).get("name").asText()).isEqualTo("Carro");
		assertThat(down.get(0).get("beforeCents").asLong()).isEqualTo(99);
		assertThat(down.get(0).get("children")).extracting(child -> child.get("beforeCents").asLong()).containsExactly(33L, 33L, 33L);
		assertThat(down.get(1).get("name").asText()).isEqualTo("Comida");
		assertThat(down.get(1).get("beforeCents").asLong()).isEqualTo(17);
		assertThat(expenses.get("beforeCents").asLong()).isEqualTo(116);
		assertThat(expenses.get("diffCents").asLong()).isEqualTo(-116);
		assertThat(expenses.get("change").asDouble()).isEqualTo(-1.0);
	}

	@Test
	void stopsBothSidesAtTheSameDayThatDayIncluded() throws Exception {
		today("2026-12-12");
		spend("2026-12-12", food, 100);
		spend("2026-12-13", food, 1000);
		spend("2026-11-12", food, 80);
		spend("2026-11-13", food, 2000);
		JsonNode result = compare("2026-11", "2026-12");
		assertThat(result.get("day").asInt()).isEqualTo(12);
		assertThat(result.at("/expenses/nowCents").asLong()).isEqualTo(100);
		assertThat(result.at("/expenses/beforeCents").asLong()).isEqualTo(80);
		JsonNode whole = json(api, "/reports/comparison?first=2026-11&second=2026-12&wholeMonth=true");
		assertThat(whole.get("day").asInt()).isEqualTo(12);
		assertThat(whole.at("/expenses/nowCents").asLong()).isEqualTo(1100);
		assertThat(whole.at("/expenses/beforeCents").asLong()).isEqualTo(2080);
	}

	@Test
	void usesTheDayOfTheFirstMonthWhenTheSecondIsNotTheCurrentOne() throws Exception {
		today("2026-12-12");
		spend("2026-12-12", food, 100);
		spend("2026-12-13", food, 1000);
		spend("2026-10-12", food, 80);
		JsonNode result = compare("2026-12", "2026-10");
		assertThat(result.get("day").asInt()).isEqualTo(12);
		assertThat(result.at("/expenses/nowCents").asLong()).isEqualTo(80);
		assertThat(result.at("/expenses/beforeCents").asLong()).isEqualTo(100);
	}

	@Test
	void measuresTheHistoryBeforeCuttingTheDays() throws Exception {
		today("2026-12-12");
		spend("2026-10-28", food, 500);
		spend("2026-11-05", food, 100);
		assertThat(compare("average", "2026-12").at("/expenses/beforeCents").asLong()).isEqualTo(50);
	}

	@Test
	void splitsCategoriesIntoUpDownAndSameLeavingOutTheOnesAtZero() throws Exception {
		String trip = category(api, "Viagem", "EXPENSE");
		String leisure = category(api, "Lazer", "EXPENSE");
		String health = category(api, "Saúde", "EXPENSE");
		String pets = category(api, "Pets", "EXPENSE");
		// Category, now, before.
		Object[][] amounts = {{trip, 30, 20}, {food, 90, 40}, {leisure, 10, 20}, {health, 5, 95}, {pets, 60, 60}, {water, 8, 8}};
		for (Object[] a : amounts) {
			spend("2026-12-01", (String) a[0], ((Integer) a[1]).longValue());
			spend("2026-11-01", (String) a[0], ((Integer) a[2]).longValue());
		}
		JsonNode expenses = compare("2026-11", "2026-12").get("expenses");
		assertThat(names(expenses.get("up"))).containsExactly("Comida=50", "Viagem=10");
		assertThat(names(expenses.get("down"))).containsExactly("Saúde=-90", "Lazer=-10");
		assertThat(names(expenses.get("same"))).containsExactly("Água=0", "Pets=0");
		assertThat(expenses.get("nowCents").asLong()).isEqualTo(203);
		assertThat(expenses.get("beforeCents").asLong()).isEqualTo(243);
		assertThat(expenses.get("diffCents").asLong()).isEqualTo(-40);
	}

	@Test
	void ordersSubcategoriesBySizeOfChangeThenName() throws Exception {
		spend("2026-12-01", f.fuel, 100);
		spend("2026-12-01", parking, 20);
		spend("2026-11-01", parking, 120);
		spend("2026-12-01", f.car, 200);
		JsonNode car = compare("2026-11", "2026-12").at("/expenses/up/0");
		assertThat(names(car.get("children"))).containsExactly("Carro=200", "Estacionamento=-100", "Gasolina=100");
	}

	@Test
	void groupsItemsWithoutACategory() throws Exception {
		spend("2026-12-01", null, 40);
		JsonNode group = compare("2026-11", "2026-12").at("/expenses/up/0");
		assertThat(group.toString()).isEqualTo("{\"key\":\"none\",\"name\":\"Sem categoria\",\"color\":\"9ca3af\",\"icon\":null,"
			+ "\"nowCents\":40,\"beforeCents\":0,\"diffCents\":40,\"change\":null,\"children\":[{\"key\":\"none\","
			+ "\"name\":\"Sem categoria\",\"isParent\":true,\"nowCents\":40,\"beforeCents\":0,\"diffCents\":40}]}");
	}

	@Test
	void echoesWhatWasComparedAndRejectsAnInvalidChoice() throws Exception {
		JsonNode result = compare("average", "2026-12");
		assertThat(result.get("first").asText()).isEqualTo("average");
		assertThat(result.get("second").asText()).isEqualTo("2026-12");
		assertThat(result.get("day").isNull()).isTrue();
		get(api, "/reports/comparison?first=2026-12&second=2026-12").andExpect(status().isBadRequest());
		get(api, "/reports/comparison?first=media&second=2026-12").andExpect(status().isBadRequest());
		get(api, "/reports/comparison?first=2026-12").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/reports/comparison?first=2026-11&second=2026-13").andExpect(status().isBadRequest());
	}

}
