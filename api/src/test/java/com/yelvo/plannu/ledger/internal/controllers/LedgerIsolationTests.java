package com.yelvo.plannu.ledger.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.ledger.internal.LedgerTestBase;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;

/**
 * Workspace A cannot see, change or use what belongs to workspace B in the ledger: 404 for ids of B, 400 when B's
 * ids are sent as references, and nothing of B in A's lists.
 */
class LedgerIsolationTests extends LedgerTestBase {

	private static final byte[] PNG = new byte[] {(byte) 0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4};

	@Test
	void anotherWorkspacesTransactionIsNotFoundForEveryOperation() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport intruder = user();
		String account = account(owner, "Private");
		String tx = tx(owner, expense(account, "Secret", 1234, "2026-12-10"));
		String path = "/transactions/" + tx;

		intruder.call(HttpMethod.GET, path).andExpect(status().isNotFound());
		intruder.call(HttpMethod.PATCH, path, Map.of("description", "Hacked")).andExpect(status().isNotFound());
		intruder.call(HttpMethod.PATCH, path + "?scope=ALL", Map.of("description", "Hacked")).andExpect(status().isNotFound());
		intruder.call(HttpMethod.PATCH, path + "/paid", Map.of("paid", false)).andExpect(status().isNotFound());
		intruder.call(HttpMethod.DELETE, path).andExpect(status().isNotFound());
		intruder.call(HttpMethod.POST, path + "/duplicates", null).andExpect(status().isNotFound());
		intruder.call(HttpMethod.PUT, path + "/invoice-payment",
			Map.of("accountId", UUID.randomUUID().toString(), "amountCents", 1, "date", "2026-12-10")).andExpect(status().isNotFound());
		intruder.call(HttpMethod.POST, "/transactions/bulk", Map.of("ids", List.of(tx), "operation", "DELETE")).andExpect(status().isNotFound());
		intruder.call(HttpMethod.GET, "/transactions?start=2026-01-01&end=2026-12-31")
			.andExpect(jsonPath("$.items.length()").value(0));
		intruder.call(HttpMethod.GET, "/transactions?start=2026-01-01&end=2026-12-31&accountIds=" + account)
			.andExpect(jsonPath("$.items.length()").value(0));

		owner.call(HttpMethod.GET, path)
			.andExpect(jsonPath("$.transaction.description").value("Secret"))
			.andExpect(jsonPath("$.transaction.amountCents").value(-1234));
	}

	@Test
	void bulkChangesDoNotReachAnotherWorkspacesRows() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport intruder = user();
		Map<String, Object> unpaid = expense(account(owner, "Private"), "Secret", 100, "2026-12-10");
		unpaid.put("paid", false);
		String tx = tx(owner, unpaid);

		intruder.call(HttpMethod.POST, "/transactions/bulk", Map.of("ids", List.of(tx), "operation", "PAID")).andExpect(status().isOk());

		owner.call(HttpMethod.GET, "/transactions/" + tx).andExpect(jsonPath("$.transaction.paid").value(false));
	}

	@Test
	void anotherWorkspacesAccountCardCategoryAndTagCannotBeUsedAsReferences() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport intruder = user();
		String foreignAccount = account(owner, "Theirs");
		String foreignCard = card(owner, 4, 10, 1000);
		String foreignCategory = owner.create("/categories", Map.of("name", "Theirs", "kind", "EXPENSE", "color", "aa", "icon", "x"));
		String foreignTag = owner.create("/tags", Map.of("name", "Theirs"));
		String own = account(intruder, "Mine");

		intruder.call(HttpMethod.POST, "/transactions", expense(foreignAccount, "x", 1, "2026-12-10")).andExpect(status().isBadRequest());
		intruder.call(HttpMethod.POST, "/transactions", cardExpense(foreignCard, "x", 1, "2026-12-10")).andExpect(status().isBadRequest());
		java.util.Map<String, Object> withCategory = expense(own, "x", 1, "2026-12-10");
		withCategory.put("categoryId", foreignCategory);
		intruder.call(HttpMethod.POST, "/transactions", withCategory).andExpect(status().isBadRequest());
		java.util.Map<String, Object> withTag = expense(own, "x", 1, "2026-12-10");
		withTag.put("tagIds", List.of(foreignTag));
		intruder.call(HttpMethod.POST, "/transactions", withTag).andExpect(status().isBadRequest());
		intruder.call(HttpMethod.POST, "/transactions/adjustments", Map.of("accountId", foreignAccount, "targetCents", 5, "date", "2026-12-10"))
			.andExpect(status().isBadRequest());

		String mine = tx(intruder, expense(own, "x", 1, "2026-12-10"));
		intruder.call(HttpMethod.PATCH, "/transactions/" + mine, Map.of("accountId", foreignAccount)).andExpect(status().isBadRequest());
		intruder.call(HttpMethod.PATCH, "/transactions/" + mine, Map.of("cardId", foreignCard)).andExpect(status().isBadRequest());
		intruder.call(HttpMethod.PATCH, "/transactions/" + mine, Map.of("categoryId", foreignCategory)).andExpect(status().isBadRequest());
		intruder.call(HttpMethod.POST, "/transactions/bulk",
			Map.of("ids", List.of(mine), "operation", "SET_CATEGORY", "categoryId", foreignCategory)).andExpect(status().isBadRequest());
	}

	@Test
	void anotherWorkspacesCardInvoicesAndSummariesAreInvisible() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport intruder = user();
		String card = card(owner, 4, 10, 100000);
		String ownerAccount = account(owner, "Itau");
		tx(owner, cardExpense(card, "Compra", 100, "2026-12-11"));
		String intruderAccount = account(intruder, "Mine");

		intruder.call(HttpMethod.GET, "/cards/" + card + "/invoices").andExpect(status().isNotFound());
		intruder.call(HttpMethod.GET, "/cards/" + card + "/invoices/2027-01/transactions").andExpect(status().isNotFound());
		intruder.call(HttpMethod.POST, "/cards/" + card + "/invoices/2027-01/payments",
			Map.of("accountId", intruderAccount, "amountCents", 100, "date", "2027-01-10")).andExpect(status().isNotFound());
		intruder.call(HttpMethod.GET, "/cards/summaries").andExpect(jsonPath("$.length()").value(0));
		owner.call(HttpMethod.GET, "/cards/" + card + "/invoices").andExpect(jsonPath("$.length()").value(1));
		owner.call(HttpMethod.GET, "/accounts/" + ownerAccount).andExpect(jsonPath("$.balanceCents").value(0));
	}

	@Test
	void anotherWorkspacesAccountBalanceAndCategoryUsageAreNotExposed() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport intruder = user();
		String account = account(owner, "Private");
		String category = owner.create("/categories", Map.of("name", "Casa", "kind", "EXPENSE", "color", "aa", "icon", "x"));
		java.util.Map<String, Object> body = expense(account, "Secret", 500, "2026-12-10");
		body.put("categoryId", category);
		tx(owner, body);

		intruder.call(HttpMethod.GET, "/accounts/" + account).andExpect(status().isNotFound());
		intruder.call(HttpMethod.GET, "/categories/" + category).andExpect(status().isNotFound());
		intruder.call(HttpMethod.GET, "/categories").andExpect(jsonPath("$[?(@.usage > 0)]").isEmpty());
		assertThat(balance(owner, account)).isEqualTo(-500);
	}

	@Test
	void anotherWorkspacesAttachmentsAreInvisible() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport intruder = user();
		String tx = tx(owner, expense(account(owner, "Private"), "Secret", 500, "2026-12-10"));
		String file = owner.read(owner.perform(post("/transactions/" + tx + "/attachments")
			.contentType(MediaType.APPLICATION_OCTET_STREAM).header("X-File-Name", "a.png").content(PNG)), "/id");

		intruder.perform(get("/attachments/" + file)).andExpect(status().isNotFound());
		intruder.perform(get("/transactions/" + tx + "/attachments")).andExpect(status().isNotFound());
		intruder.perform(post("/transactions/" + tx + "/attachments").contentType(MediaType.APPLICATION_OCTET_STREAM)
			.content(PNG)).andExpect(status().isNotFound());
		intruder.perform(delete("/transactions/" + tx + "/attachments").param("ids", file)).andExpect(status().isNotFound());

		owner.perform(get("/attachments/" + file)).andExpect(status().isOk());
		assertThat(new String(PNG, 1, 3, StandardCharsets.ISO_8859_1)).isEqualTo("PNG");
	}

}
