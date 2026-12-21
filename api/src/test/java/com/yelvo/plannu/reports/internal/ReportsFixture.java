package com.yelvo.plannu.reports.internal;

import com.yelvo.plannu.ApiTestSupport;
import java.util.HashMap;
import java.util.Map;

/**
 * The data every report test starts from, as in web/test/reports.test.ts: a checking and a savings account, a card
 * that closes on the 4th and is paid on the 10th from the checking account, and the categories Carro (with the
 * subcategory Gasolina) and Faturamento.
 */
public final class ReportsFixture {

	public final ApiTestSupport api;
	public final String checking;
	public final String savings;
	public final String card;
	public final String car;
	public final String fuel;
	public final String sales;

	public ReportsFixture(ApiTestSupport api) throws Exception {
		this.api = api;
		checking = api.create("/accounts", Map.of("name", "Checking"));
		savings = api.create("/accounts", Map.of("name", "Savings"));
		Map<String, Object> cardBody = new HashMap<>(Map.of("name", "Card", "limitCents", 500000, "closingDay", 4, "dueDay", 10));
		cardBody.put("paymentAccountId", checking);
		card = api.create("/cards", cardBody);
		car = ReportsTestBase.category(api, "Carro", "EXPENSE");
		fuel = ReportsTestBase.category(api, "Gasolina", "EXPENSE", car);
		sales = ReportsTestBase.category(api, "Faturamento", "INCOME");
	}

}
