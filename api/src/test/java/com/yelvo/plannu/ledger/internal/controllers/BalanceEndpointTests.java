package com.yelvo.plannu.ledger.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.ledger.internal.LedgerTestBase;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/**
 * Account balances and forecast, balance adjustments, the opening balance, and the rules that connect accounts,
 * categories and tags to the transactions that use them (the phase 2 gaps).
 */
class BalanceEndpointTests extends LedgerTestBase {

	private static LocalDate today() {
		return LocalDate.now(ZoneOffset.ofHours(-3));
	}

	@Test
	void adjustsTheBalanceToTheInformedValue() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		tx(api, income(account, "Salário", 400000, "2026-12-07"));

		api.call(HttpMethod.POST, "/transactions/adjustments", Map.of("accountId", account, "targetCents", 38, "date", "2026-12-09"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.deltaCents").value(-399962))
			.andExpect(jsonPath("$.transaction.type").value("ADJUSTMENT"))
			.andExpect(jsonPath("$.transaction.description").value("Ajuste de saldo"))
			.andExpect(jsonPath("$.transaction.paid").value(true));

		assertThat(balance(api, account)).isEqualTo(38);
	}

	@Test
	void anAdjustmentIsFiledUnderTheSystemCategoryOfItsDirection() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");

		String up = api.read(api.call(HttpMethod.POST, "/transactions/adjustments",
			Map.of("accountId", account, "targetCents", 1000, "date", "2026-12-09", "description", "  Acerto ")), "/transaction/categoryId");
		String down = api.read(api.call(HttpMethod.POST, "/transactions/adjustments",
			Map.of("accountId", account, "targetCents", 400, "date", "2026-12-10")), "/transaction/categoryId");

		api.call(HttpMethod.GET, "/categories/" + up).andExpect(jsonPath("$.systemKey").value("adjustment_in"))
			.andExpect(jsonPath("$.usage").value(1));
		api.call(HttpMethod.GET, "/categories/" + down).andExpect(jsonPath("$.systemKey").value("adjustment_out"));
		api.call(HttpMethod.GET, "/transactions?start=2026-12-09&end=2026-12-09&accountIds=" + account)
			.andExpect(jsonPath("$.items[0].description").value("Acerto"))
			.andExpect(jsonPath("$.items[0].amountCents").value(1000));
	}

	@Test
	void postsNothingWhenTheBalanceAlreadyMatches() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");

		api.call(HttpMethod.POST, "/transactions/adjustments", Map.of("accountId", account, "targetCents", 0, "date", "2026-12-09"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.deltaCents").value(0))
			.andExpect(jsonPath("$.transaction").doesNotExist());
		api.call(HttpMethod.GET, "/transactions?start=2026-12-01&end=2026-12-31")
			.andExpect(jsonPath("$.items.length()").value(0));
	}

	@Test
	void adjustmentsValidateTheirInput() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/transactions/adjustments",
			Map.of("accountId", UUID.randomUUID().toString(), "targetCents", 1, "date", "2026-12-09"))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Conta não encontrada."));
		api.call(HttpMethod.POST, "/transactions/adjustments", "{}").andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/transactions/adjustments",
			Map.of("accountId", account(api, "A"), "targetCents", 10_000_000_000_001L, "date", "2026-12-09"))
			.andExpect(status().isBadRequest());
	}

	@Test
	void anOpeningBalanceIsPostedAsASaldoInicialAdjustmentDatedToday() throws Exception {
		ApiTestSupport api = user();
		Map<String, Object> body = new HashMap<>(Map.of("name", "Nova", "initialBalanceCents", 123456));

		String id = api.create("/accounts", body);

		assertThat(balance(api, id)).isEqualTo(123456);
		api.call(HttpMethod.GET, "/transactions?start=" + today() + "&end=" + today() + "&accountIds=" + id)
			.andExpect(jsonPath("$.items.length()").value(1))
			.andExpect(jsonPath("$.items[0].description").value("Saldo inicial"))
			.andExpect(jsonPath("$.items[0].type").value("ADJUSTMENT"));
	}

	@Test
	void aNegativeOpeningBalanceAndAZeroOne() throws Exception {
		ApiTestSupport api = user();
		String negative = api.create("/accounts", Map.of("name", "Cheque", "initialBalanceCents", -5000));
		String zero = api.create("/accounts", Map.of("name", "Zero", "initialBalanceCents", 0));
		String none = api.create("/accounts", Map.of("name", "None"));

		assertThat(balance(api, negative)).isEqualTo(-5000);
		assertThat(balance(api, zero)).isZero();
		assertThat(balance(api, none)).isZero();
		api.call(HttpMethod.GET, "/transactions?start=" + today() + "&end=" + today() + "&accountIds=" + zero + "," + none)
			.andExpect(jsonPath("$.items.length()").value(0));
	}

	@Test
	void theOpeningBalanceIsIgnoredOnUpdate() throws Exception {
		ApiTestSupport api = user();
		String id = api.create("/accounts", Map.of("name", "A", "initialBalanceCents", 1000));

		api.call(HttpMethod.PUT, "/accounts/" + id, Map.of("name", "A2", "initialBalanceCents", 99999))
			.andExpect(jsonPath("$.balanceCents").value(1000));
	}

	@Test
	void balanceCountsPaidRowsAndForecastAlsoPendingOnesUntilTheEndOfTheViewedMonth() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		tx(api, income(account, "Salário", 100000, "2026-12-05"));
		Map<String, Object> pending = expense(account, "Aluguel", 30000, "2026-12-20");
		pending.put("paid", false);
		tx(api, pending);
		Map<String, Object> later = expense(account, "Seguro", 5000, "2027-02-10");
		later.put("paid", false);
		tx(api, later);

		api.call(HttpMethod.GET, "/accounts/" + account + "?until=2026-12-31")
			.andExpect(jsonPath("$.balanceCents").value(100000))
			.andExpect(jsonPath("$.forecastCents").value(70000));
		api.call(HttpMethod.GET, "/accounts/" + account + "?until=2027-02-28")
			.andExpect(jsonPath("$.forecastCents").value(65000));
		api.call(HttpMethod.GET, "/accounts/" + account + "?until=2026-12-19")
			.andExpect(jsonPath("$.forecastCents").value(100000));
		api.call(HttpMethod.GET, "/accounts?until=2026-12-31")
			.andExpect(jsonPath("$[0].balanceCents").value(100000))
			.andExpect(jsonPath("$[0].forecastCents").value(70000));
		api.call(HttpMethod.GET, "/accounts/" + account + "?until=nope").andExpect(status().isBadRequest());
	}

	@Test
	void cardItemsAreNotOnAnyAccountUntilTheInvoiceIsPaid() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 505000);
		tx(api, cardExpense(card, "Revisão", 82500, "2026-12-11"));
		assertThat(balance(api, account)).isZero();

		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2027-01/payments",
			Map.of("accountId", account, "amountCents", 82500, "date", "2027-01-10")).andExpect(status().isCreated());

		assertThat(balance(api, account)).isEqualTo(-82500);
	}

	@Test
	void anAccountWithTransactionsCannotBeDeletedButOneWithoutCan() throws Exception {
		ApiTestSupport api = user();
		String used = account(api, "Used");
		String destination = account(api, "Destination");
		String unused = account(api, "Unused");
		Map<String, Object> transfer = expense(used, "Mover", 100, "2026-12-02");
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", destination);
		String id = tx(api, transfer);

		api.call(HttpMethod.DELETE, "/accounts/" + used).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("Esta conta tem lançamentos. Arquive em vez de excluir."));
		api.call(HttpMethod.DELETE, "/accounts/" + destination).andExpect(status().isConflict());
		api.call(HttpMethod.DELETE, "/accounts/" + unused).andExpect(status().isNoContent());

		api.call(HttpMethod.DELETE, "/transactions/" + id).andExpect(status().isNoContent());
		api.call(HttpMethod.DELETE, "/accounts/" + used).andExpect(status().isNoContent());
		api.call(HttpMethod.DELETE, "/accounts/" + destination).andExpect(status().isNoContent());
	}

	@Test
	void anAccountThatOnlyHadAnOpeningBalanceStillCountsAsUsed() throws Exception {
		ApiTestSupport api = user();
		String id = api.create("/accounts", Map.of("name", "A", "initialBalanceCents", 10));

		api.call(HttpMethod.DELETE, "/accounts/" + id).andExpect(status().isConflict());
	}

	@Test
	void deletingACategoryMovesItsTransactionsToTheChosenOne() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String doomed = api.create("/categories", Map.of("name", "Velha", "kind", "EXPENSE", "color", "aa", "icon", "x"));
		String target = api.create("/categories", Map.of("name", "Nova", "kind", "EXPENSE", "color", "aa", "icon", "x"));
		Map<String, Object> body = expense(account, "Compra", 100, "2026-12-02");
		body.put("categoryId", doomed);
		String id = tx(api, body);

		api.call(HttpMethod.GET, "/categories/" + doomed).andExpect(jsonPath("$.usage").value(1));
		api.call(HttpMethod.DELETE, "/categories/" + doomed + "?moveTo=" + target).andExpect(status().isNoContent());

		api.call(HttpMethod.GET, "/transactions/" + id).andExpect(jsonPath("$.transaction.categoryId").value(target));
		api.call(HttpMethod.GET, "/categories/" + target).andExpect(jsonPath("$.usage").value(1));
	}

	@Test
	void deletingACategoryWithoutDestinationLeavesItsTransactionsWithoutCategory() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String doomed = api.create("/categories", Map.of("name", "Velha", "kind", "EXPENSE", "color", "aa", "icon", "x"));
		Map<String, Object> body = expense(account, "Compra", 100, "2026-12-02");
		body.put("categoryId", doomed);
		String id = tx(api, body);

		api.call(HttpMethod.DELETE, "/categories/" + doomed).andExpect(status().isNoContent());

		api.call(HttpMethod.GET, "/transactions/" + id)
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.transaction.categoryId").doesNotExist());
	}

	@Test
	void tagUsageCountsTransactionsAndDeletingATagUnlinksIt() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String tag = api.create("/tags", Map.of("name", "Casa"));
		Map<String, Object> body = expense(account, "Luz", 100, "2026-12-02");
		body.put("tagIds", java.util.List.of(tag));
		String first = tx(api, body);
		tx(api, body);

		api.call(HttpMethod.GET, "/tags/" + tag).andExpect(jsonPath("$.usage").value(2));
		api.call(HttpMethod.DELETE, "/transactions/" + first).andExpect(status().isNoContent());
		api.call(HttpMethod.GET, "/tags/" + tag).andExpect(jsonPath("$.usage").value(1));

		api.call(HttpMethod.DELETE, "/tags/" + tag).andExpect(status().isNoContent());
		api.call(HttpMethod.GET, "/transactions?start=2026-12-01&end=2026-12-31")
			.andExpect(jsonPath("$.items.length()").value(1))
			.andExpect(jsonPath("$.items[0].tagIds.length()").value(0));
	}

	@Test
	void patchingTagsReplacesThemOnEveryRowOfTheScope() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String casa = api.create("/tags", Map.of("name", "Casa"));
		Map<String, Object> body = expense(account, "Plano", 100, "2026-12-02");
		body.put("tagIds", java.util.List.of(casa));
		body.put("repeat", Map.of("mode", "INSTALLMENT", "count", 2, "periodicity", "MONTHLY", "value", "EACH"));
		String id = tx(api, body);

		api.call(HttpMethod.PATCH, "/transactions/" + id + "?scope=ALL", Map.of("newTags", java.util.List.of("Novo")))
			.andExpect(jsonPath("$.length()").value(2))
			.andExpect(jsonPath("$[0].tagIds.length()").value(1))
			.andExpect(jsonPath("$[1].tagIds.length()").value(1));
		api.call(HttpMethod.GET, "/tags/" + casa).andExpect(jsonPath("$.usage").value(0));
		api.call(HttpMethod.PATCH, "/transactions/" + id + "?scope=ALL", Map.of("tagIds", java.util.List.of()))
			.andExpect(jsonPath("$[0].tagIds.length()").value(0));
	}

}
