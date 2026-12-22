package com.yelvo.plannu.ledger.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import jakarta.persistence.EntityManagerFactory;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;

/**
 * The data access ADR asks for a test that notices a read that turns into one query per row (N+1). Hibernate counts the
 * statements it prepares; a read must prepare the same number of them for 3 rows and for 30.
 */
@SpringBootTest(properties = "spring.jpa.properties.hibernate.generate_statistics=true")
class QueryCountTests extends LedgerTestBase {

	@Autowired
	private EntityManagerFactory entityManagerFactory;

	/** Statements prepared while the request runs. */
	private long statementsOf(ApiTestSupport api, HttpMethod method, String path, Object body) throws Exception {
		Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
		long before = statistics.getPrepareStatementCount();
		api.call(method, path, body).andExpect(status().is2xxSuccessful());
		return statistics.getPrepareStatementCount() - before;
	}

	private void addTransactions(ApiTestSupport api, String account, String category, String tag, int count) throws Exception {
		for (int i = 0; i < count; i++) {
			Map<String, Object> body = expense(account, "Item " + i, 100 + i, "2026-12-05");
			body.put("categoryId", category);
			body.put("tagIds", List.of(tag));
			tx(api, body);
		}
	}

	@Test
	void theTransactionListPreparesTheSameStatementsForFewRowsAndForMany() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		String category = api.create("/categories", Map.of("name", "Mercado", "kind", "EXPENSE"));
		String tag = api.create("/tags", Map.of("name", "casa"));
		String path = "/transactions?start=2026-12-01&end=2026-12-31";
		addTransactions(api, account, category, tag, 3);
		statementsOf(api, HttpMethod.GET, path, null);

		long few = statementsOf(api, HttpMethod.GET, path, null);
		addTransactions(api, account, category, tag, 27);
		long many = statementsOf(api, HttpMethod.GET, path, null);

		assertThat(many).isEqualTo(few);
	}

	@Test
	void theInvoiceReadsPrepareTheSameStatementsWhateverTheNumberOfPurchases() throws Exception {
		ApiTestSupport api = user();
		String card = card(api, 4, 10, 500000);
		for (int i = 0; i < 3; i++) {
			tx(api, cardExpense(card, "Compra " + i, 1000, "2026-12-0" + (i + 1)));
		}
		statementsOf(api, HttpMethod.GET, "/cards/summaries", null);
		long summariesFew = statementsOf(api, HttpMethod.GET, "/cards/summaries", null);
		long invoicesFew = statementsOf(api, HttpMethod.GET, "/cards/" + card + "/invoices", null);
		long itemsFew = statementsOf(api, HttpMethod.GET, "/cards/" + card + "/invoices/2027-01/transactions", null);

		for (int i = 0; i < 27; i++) {
			tx(api, cardExpense(card, "Outra " + i, 1000 + i, "2026-12-0" + (i % 3 + 1)));
		}

		assertThat(statementsOf(api, HttpMethod.GET, "/cards/summaries", null)).isEqualTo(summariesFew);
		assertThat(statementsOf(api, HttpMethod.GET, "/cards/" + card + "/invoices", null)).isEqualTo(invoicesFew);
		assertThat(statementsOf(api, HttpMethod.GET, "/cards/" + card + "/invoices/2027-01/transactions", null)).isEqualTo(itemsFew);
	}

	@Test
	void theInvoicesOfAMonthPrepareTheSameStatementsForOneCardAndForFour() throws Exception {
		ApiTestSupport api = user();
		String card = card(api, 4, 10, 500000);
		tx(api, cardExpense(card, "Compra", 1000, "2026-12-01"));
		statementsOf(api, HttpMethod.GET, "/cards/invoices?month=2027-01", null);
		long one = statementsOf(api, HttpMethod.GET, "/cards/invoices?month=2027-01", null);

		for (int i = 0; i < 3; i++) {
			String other = api.create("/cards", Map.of("name", "Outro " + i, "limitCents", 100000, "closingDay", 4, "dueDay", 10));
			tx(api, cardExpense(other, "Compra", 1000, "2026-12-01"));
		}

		assertThat(statementsOf(api, HttpMethod.GET, "/cards/invoices?month=2027-01", null)).isEqualTo(one);
	}

	@Test
	void theCardSummariesPrepareTheSameStatementsForOneCardAndForFour() throws Exception {
		ApiTestSupport api = user();
		String card = card(api, 4, 10, 500000);
		tx(api, cardExpense(card, "Compra", 1000, "2026-12-01"));
		statementsOf(api, HttpMethod.GET, "/cards/summaries", null);
		long one = statementsOf(api, HttpMethod.GET, "/cards/summaries", null);

		for (int i = 0; i < 3; i++) {
			String other = api.create("/cards", Map.of("name", "Outro " + i, "limitCents", 100000, "closingDay", 4, "dueDay", 10));
			tx(api, cardExpense(other, "Compra", 1000, "2026-12-01"));
		}

		assertThat(statementsOf(api, HttpMethod.GET, "/cards/summaries", null)).isEqualTo(one);
	}

	@Test
	void aBulkDeleteLoadsTheSelectionOnceAndRemovesOneRowPerStatement() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		List<String> small = new ArrayList<>();
		List<String> large = new ArrayList<>();
		for (int i = 0; i < 2; i++) {
			small.add(tx(api, expense(account, "A" + i, 100, "2026-12-05")));
		}
		for (int i = 0; i < 12; i++) {
			large.add(tx(api, expense(account, "B" + i, 100, "2026-12-05")));
		}

		long two = statementsOf(api, HttpMethod.POST, "/transactions/bulk", Map.of("ids", small, "operation", "DELETE"));
		long twelve = statementsOf(api, HttpMethod.POST, "/transactions/bulk", Map.of("ids", large, "operation", "DELETE"));

		// Ten more rows cost ten more DELETE statements and not one more read each (that would be twenty).
		assertThat(twelve - two).isLessThanOrEqualTo(10);
	}

}
