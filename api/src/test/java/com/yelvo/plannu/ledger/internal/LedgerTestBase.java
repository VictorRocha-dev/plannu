package com.yelvo.plannu.ledger.internal;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.TestcontainersConfiguration;
import java.util.HashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

/**
 * Shared arrangement of the ledger tests: every test works as a new person with an empty workspace.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
public abstract class LedgerTestBase {

	@Autowired
	protected MockMvc mvc;
	@Autowired
	protected ObjectMapper json;

	protected ApiTestSupport user() {
		return new ApiTestSupport(mvc, json);
	}

	protected static String account(ApiTestSupport api, String name) throws Exception {
		return api.create("/accounts", Map.of("name", name));
	}

	/** A card with the closing day 4 and due day 10 of the old tests ("Itaú - Crédito"). */
	protected static String card(ApiTestSupport api, int closingDay, int dueDay, long limitCents) throws Exception {
		return api.create("/cards", Map.of("name", "Card " + closingDay, "limitCents", limitCents,
			"closingDay", closingDay, "dueDay", dueDay));
	}

	protected static Map<String, Object> expense(String accountId, String description, long cents, String date) {
		Map<String, Object> body = new HashMap<>();
		body.put("kind", "EXPENSE");
		body.put("description", description);
		body.put("amountCents", cents);
		body.put("date", date);
		body.put("paid", true);
		body.put("accountId", accountId);
		return body;
	}

	protected static Map<String, Object> income(String accountId, String description, long cents, String date) {
		Map<String, Object> body = expense(accountId, description, cents, date);
		body.put("kind", "INCOME");
		return body;
	}

	protected static Map<String, Object> cardExpense(String cardId, String description, long cents, String date) {
		Map<String, Object> body = expense(null, description, cents, date);
		body.remove("accountId");
		body.put("cardId", cardId);
		return body;
	}

	/** Creates a transaction and answers the id of the first row created. */
	protected static String tx(ApiTestSupport api, Map<String, Object> body) throws Exception {
		return api.read(api.call(HttpMethod.POST, "/transactions", body), "/0/id");
	}

	protected static long balance(ApiTestSupport api, String accountId) throws Exception {
		return Long.parseLong(api.read(api.call(HttpMethod.GET, "/accounts/" + accountId), "/balanceCents"));
	}

}
