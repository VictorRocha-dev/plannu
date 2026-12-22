package com.yelvo.plannu.ledger.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.ledger.internal.LedgerTestBase;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;

/**
 * Creating, editing and removing transactions. The scenarios of web/test/mutations.test.ts and transactions.test.ts
 * run here through the HTTP API, with the same figures.
 */
class TransactionEndpointTests extends LedgerTestBase {

	private static Map<String, Object> installments(Map<String, Object> body, int count) {
		body.put("repeat", Map.of("mode", "INSTALLMENT", "count", count, "periodicity", "MONTHLY"));
		return body;
	}

	private List<String> ids(ApiTestSupport api, Map<String, Object> body) throws Exception {
		var result = api.call(HttpMethod.POST, "/transactions", body).andExpect(status().isCreated()).andReturn();
		return json.readTree(result.getResponse().getContentAsString()).valueStream().map(n -> n.at("/id").asText()).toList();
	}

	@Test
	void storesExpensesAsNegativeCentsOnTheAccount() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");

		var result = api.call(HttpMethod.POST, "/transactions", expense(account, "  Mercado ", 1650, "2026-12-10"))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.length()").value(1))
			.andExpect(jsonPath("$[0].type").value("EXPENSE"))
			.andExpect(jsonPath("$[0].description").value("Mercado"))
			.andExpect(jsonPath("$[0].amountCents").value(-1650))
			.andExpect(jsonPath("$[0].paid").value(true))
			.andExpect(jsonPath("$[0].seriesId").doesNotExist())
			.andReturn();
		String id = json.readTree(result.getResponse().getContentAsString()).at("/0/id").asText();

		assertThat(result.getResponse().getHeader("Location")).isEqualTo("/transactions/" + id);
		assertThat(balance(api, account)).isEqualTo(-1650);
	}

	@Test
	void incomesAreStoredPositive() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		tx(api, income(account, "Salário", 400000, "2026-12-07"));
		assertThat(balance(api, account)).isEqualTo(400000);
	}

	@Test
	void splitsCardInstallmentsAcrossConsecutiveInvoicesKeepingThePurchaseDate() throws Exception {
		ApiTestSupport api = user();
		String card = card(api, 4, 10, 505000);

		var result = api.call(HttpMethod.POST, "/transactions", installments(cardExpense(card, "Relógio", 74600, "2026-08-21"), 5))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.length()").value(5));
		String[] invoices = {"2026-09", "2026-10", "2026-11", "2026-12", "2027-01"};
		for (int i = 0; i < 5; i++) {
			result.andExpect(jsonPath("$[" + i + "].invoiceMonth").value(invoices[i]))
				.andExpect(jsonPath("$[" + i + "].amountCents").value(-14920))
				.andExpect(jsonPath("$[" + i + "].purchaseDate").value("2026-08-21"))
				.andExpect(jsonPath("$[" + i + "].installmentNumber").value(i + 1))
				.andExpect(jsonPath("$[" + i + "].installmentTotal").value(5))
				.andExpect(jsonPath("$[" + i + "].seriesKind").value("INSTALLMENT"))
				.andExpect(jsonPath("$[" + i + "].paid").value(true));
		}
		result.andExpect(jsonPath("$[4].date").value("2026-12-21"));
	}

	@Test
	void anInstallmentTotalIsSplitWithTheRemainderOnTheFirstAndEachKeepsTheTypedValue() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");

		api.call(HttpMethod.POST, "/transactions", installments(expense(account, "Academia", 14990, "2026-12-13"), 4))
			.andExpect(jsonPath("$[0].amountCents").value(-3749))
			.andExpect(jsonPath("$[1].amountCents").value(-3747));

		Map<String, Object> each = expense(account, "TV", 1000, "2026-12-13");
		each.put("repeat", Map.of("mode", "INSTALLMENT", "count", 3, "periodicity", "MONTHLY", "value", "EACH"));
		api.call(HttpMethod.POST, "/transactions", each)
			.andExpect(jsonPath("$[0].amountCents").value(-1000))
			.andExpect(jsonPath("$[2].amountCents").value(-1000));
	}

	@Test
	void movesMoneyBetweenAccountsWithOneTransferRow() throws Exception {
		ApiTestSupport api = user();
		String itau = account(api, "Itau");
		String reserve = account(api, "Reserva");
		Map<String, Object> body = expense(itau, "Guardar", 50000, "2026-12-02");
		body.put("kind", "TRANSFER");
		body.put("toAccountId", reserve);

		api.call(HttpMethod.POST, "/transactions", body)
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$[0].type").value("TRANSFER"))
			.andExpect(jsonPath("$[0].amountCents").value(50000))
			.andExpect(jsonPath("$[0].toAccountId").value(reserve));

		assertThat(balance(api, itau)).isEqualTo(-50000);
		assertThat(balance(api, reserve)).isEqualTo(50000);
	}

	@Test
	void writesAboutFiveYearsOfAFixedMonthlyExpense() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		Map<String, Object> body = expense(account, "Garagem", 20000, "2026-12-20");
		body.put("paid", false);
		body.put("repeat", Map.of("mode", "FIXED", "periodicity", "MONTHLY"));

		api.call(HttpMethod.POST, "/transactions", body)
			.andExpect(jsonPath("$.length()").value(60))
			.andExpect(jsonPath("$[0].seriesKind").value("FIXED"))
			.andExpect(jsonPath("$[0].periodicity").value("MONTHLY"))
			.andExpect(jsonPath("$[0].installmentTotal").doesNotExist())
			.andExpect(jsonPath("$[59].installmentNumber").value(60))
			.andExpect(jsonPath("$[?(@.paid == true)]").isEmpty());
	}

	@Test
	void laterOccurrencesAreOnlyPaidWhenTheirDateHasPassed() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		LocalDate today = LocalDate.now(ZoneOffset.ofHours(-3));
		Map<String, Object> body = expense(account, "Assinatura", 1000, today.minusMonths(2).toString());
		body.put("repeat", Map.of("mode", "INSTALLMENT", "count", 4, "periodicity", "MONTHLY", "value", "EACH"));

		api.call(HttpMethod.POST, "/transactions", body)
			.andExpect(jsonPath("$[0].paid").value(true))
			.andExpect(jsonPath("$[1].paid").value(true))
			.andExpect(jsonPath("$[2].paid").value(true))
			.andExpect(jsonPath("$[3].paid").value(false));
	}

	@Test
	void theFirstOccurrenceKeepsWhatWasTypedEvenInTheFuture() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		Map<String, Object> body = expense(account, "Futuro", 1000, LocalDate.now(ZoneOffset.ofHours(-3)).plusMonths(1).toString());

		api.call(HttpMethod.POST, "/transactions", body).andExpect(jsonPath("$[0].paid").value(true));
	}

	@Test
	void aFixedCardChargeFollowsItsOwnDateShiftedByTheFirstInvoiceChoice() throws Exception {
		ApiTestSupport api = user();
		String card = card(api, 4, 10, 100000);
		Map<String, Object> body = cardExpense(card, "Streaming", 3000, "2026-12-03");
		body.put("invoiceMonth", "2027-01");
		body.put("repeat", Map.of("mode", "FIXED", "periodicity", "MONTHLY"));

		api.call(HttpMethod.POST, "/transactions", body)
			.andExpect(jsonPath("$[0].invoiceMonth").value("2027-01"))
			.andExpect(jsonPath("$[1].invoiceMonth").value("2027-02"))
			.andExpect(jsonPath("$[2].invoiceMonth").value("2027-03"));
	}

	@Test
	void rejectsBadInputWithTheOldMessages() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String other = account(api, "Other");

		api.call(HttpMethod.POST, "/transactions", expense(account, "   ", 100, "2026-12-02"))
			.andExpect(status().isBadRequest())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.errors[0].message").value("Informe uma descrição."));
		api.call(HttpMethod.POST, "/transactions", expense(account, "x", 0, "2026-12-02")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].message").value("Informe um valor maior que zero."));
		api.call(HttpMethod.POST, "/transactions", expense(account, "x", -5, "2026-12-02")).andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/transactions", expense(account, "x", 5, "2026-13-45")).andExpect(status().isBadRequest());
		Map<String, Object> badInvoice = expense(account, "x", 5, "2026-12-02");
		badInvoice.put("invoiceMonth", "2026-13");
		api.call(HttpMethod.POST, "/transactions", badInvoice).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].message").value("Fatura inválida."));

		Map<String, Object> toSame = expense(account, "x", 100, "2026-12-02");
		toSame.put("kind", "TRANSFER");
		toSame.put("toAccountId", account);
		api.call(HttpMethod.POST, "/transactions", toSame).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Origem e destino precisam ser contas diferentes."));
		toSame.remove("toAccountId");
		api.call(HttpMethod.POST, "/transactions", toSame).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha a conta de destino."));
		String card = card(api, 4, 10, 100);
		Map<String, Object> fromCard = cardExpense(card, "x", 100, "2026-12-02");
		fromCard.put("kind", "TRANSFER");
		fromCard.put("toAccountId", other);
		api.call(HttpMethod.POST, "/transactions", fromCard).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Transferências saem de uma conta."));

		for (int count : new int[] {1, 481}) {
			api.call(HttpMethod.POST, "/transactions", installments(expense(account, "x", 100, "2026-12-02"), count))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors[0].message").value("Parcelas entre 2 e 480."));
		}
		Map<String, Object> noPeriodicity = expense(account, "x", 100, "2026-12-02");
		noPeriodicity.put("repeat", Map.of("mode", "FIXED"));
		api.call(HttpMethod.POST, "/transactions", noPeriodicity).andExpect(status().isBadRequest());
		Map<String, Object> noCount = expense(account, "x", 100, "2026-12-02");
		noCount.put("repeat", Map.of("mode", "INSTALLMENT", "periodicity", "MONTHLY"));
		api.call(HttpMethod.POST, "/transactions", noCount).andExpect(status().isBadRequest());

		Map<String, Object> noOrigin = expense(account, "x", 100, "2026-12-02");
		noOrigin.remove("accountId");
		api.call(HttpMethod.POST, "/transactions", noOrigin).andExpect(status().isBadRequest());
		Map<String, Object> both = expense(account, "x", 100, "2026-12-02");
		both.put("cardId", card);
		api.call(HttpMethod.POST, "/transactions", both).andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/transactions", expense(UUID.randomUUID().toString(), "x", 1, "2026-12-02"))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.errors[0].field").value("accountId"));
		api.call(HttpMethod.POST, "/transactions", cardExpense(UUID.randomUUID().toString(), "x", 1, "2026-12-02"))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Cartão não encontrado."));
		Map<String, Object> badCategory = expense(account, "x", 1, "2026-12-02");
		badCategory.put("categoryId", UUID.randomUUID().toString());
		api.call(HttpMethod.POST, "/transactions", badCategory).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("categoryId"));
		Map<String, Object> badTag = expense(account, "x", 1, "2026-12-02");
		badTag.put("tagIds", List.of(UUID.randomUUID().toString()));
		api.call(HttpMethod.POST, "/transactions", badTag).andExpect(status().isBadRequest());
	}

	@Test
	void tagsAreLinkedReusedAndCreatedByName() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String casa = api.create("/tags", Map.of("name", "Casa"));
		Map<String, Object> body = expense(account, "Luz", 1000, "2026-12-02");
		body.put("tagIds", List.of(casa));
		body.put("newTags", List.of("casa", " Viagem ", "  "));

		api.call(HttpMethod.POST, "/transactions", body)
			.andExpect(jsonPath("$[0].tagIds.length()").value(2))
			.andExpect(jsonPath("$[0].tagIds[0]").value(casa));

		api.call(HttpMethod.GET, "/tags").andExpect(jsonPath("$.length()").value(2))
			.andExpect(jsonPath("$[0].name").value("Casa")).andExpect(jsonPath("$[0].usage").value(1))
			.andExpect(jsonPath("$[1].name").value("Viagem")).andExpect(jsonPath("$[1].usage").value(1));
	}

	@Test
	void updatesTheChosenOccurrenceAndTheFollowingOnes() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		Map<String, Object> body = installments(expense(account, "Academia", 14990, "2026-12-13"), 4);
		body.put("paid", false);
		List<String> ids = ids(api, body);

		api.call(HttpMethod.PATCH, "/transactions/" + ids.get(2) + "?scope=FUTURE", Map.of("amountCents", 9990))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.length()").value(2));

		api.call(HttpMethod.GET, "/transactions?start=2026-12-01&end=2027-12-31&accountIds=" + account)
			.andExpect(jsonPath("$.items[0].amountCents").value(-9990))
			.andExpect(jsonPath("$.items[1].amountCents").value(-9990))
			.andExpect(jsonPath("$.items[2].amountCents").value(-3747))
			.andExpect(jsonPath("$.items[3].amountCents").value(-3749));
	}

	@Test
	void dateAndPaidChangeOnlyTheChosenRowAndTheOthersOfTheScopeKeepTheirDates() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		Map<String, Object> body = installments(expense(account, "TV", 30000, "2026-12-01"), 3);
		body.put("paid", false);
		List<String> ids = ids(api, body);

		Map<String, Object> patch = new HashMap<>();
		patch.put("date", "2026-12-15");
		patch.put("paid", true);
		patch.put("description", "TV nova");
		var result = api.call(HttpMethod.PATCH, "/transactions/" + ids.get(0) + "?scope=ALL", patch)
			.andExpect(jsonPath("$.length()").value(3)).andReturn();

		var rows = json.readTree(result.getResponse().getContentAsString());
		for (var row : rows) {
			assertThat(row.at("/description").asText()).isEqualTo("TV nova");
			boolean first = row.at("/id").asText().equals(ids.get(0));
			assertThat(row.at("/paid").asBoolean()).isEqualTo(first);
			assertThat(row.at("/date").asText().equals("2026-12-15")).isEqualTo(first);
			// an installment keeps the purchase date: only fixed series and single rows follow the new date
			assertThat(row.at("/purchaseDate").asText()).isEqualTo("2026-12-01");
		}
	}

	@Test
	void aSingleRowFollowsItsNewDateAsPurchaseDate() throws Exception {
		ApiTestSupport api = user();
		String id = tx(api, expense(account(api, "Itau"), "Café", 500, "2026-12-01"));

		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("date", "2026-12-09"))
			.andExpect(jsonPath("$[0].date").value("2026-12-09"))
			.andExpect(jsonPath("$[0].purchaseDate").value("2026-12-09"));
	}

	@Test
	void absentFieldsStayAndNullClearsCategoryAndNotes() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String category = api.create("/categories", Map.of("name", "Casa", "kind", "EXPENSE", "color", "aa", "icon", "home"));
		Map<String, Object> body = expense(account, "Luz", 1000, "2026-12-02");
		body.put("categoryId", category);
		body.put("notes", "  conta de luz ");
		String id = tx(api, body);

		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("description", "Energia"))
			.andExpect(jsonPath("$[0].description").value("Energia"))
			.andExpect(jsonPath("$[0].categoryId").value(category))
			.andExpect(jsonPath("$[0].notes").value("conta de luz"));
		api.call(HttpMethod.PATCH, "/transactions/" + id, "{\"categoryId\":null,\"notes\":null}")
			.andExpect(jsonPath("$[0].categoryId").doesNotExist())
			.andExpect(jsonPath("$[0].notes").doesNotExist())
			.andExpect(jsonPath("$[0].description").value("Energia"));
	}

	@Test
	void movingToACardForcesPaidAndPicksTheInvoiceAndMovingBackClearsIt() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 100000);
		Map<String, Object> body = expense(account, "Jantar", 8000, "2026-12-11");
		body.put("paid", false);
		String id = tx(api, body);

		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("cardId", card))
			.andExpect(jsonPath("$[0].cardId").value(card))
			.andExpect(jsonPath("$[0].accountId").doesNotExist())
			.andExpect(jsonPath("$[0].paid").value(true))
			.andExpect(jsonPath("$[0].invoiceMonth").value("2027-01"));
		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("accountId", account))
			.andExpect(jsonPath("$[0].cardId").doesNotExist())
			.andExpect(jsonPath("$[0].invoiceMonth").doesNotExist());
		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("accountId", account, "cardId", card))
			.andExpect(status().isBadRequest());
	}

	@Test
	void changingTheDateOfACardItemMovesItToTheInvoiceOfTheNewDateUnlessOneIsChosen() throws Exception {
		ApiTestSupport api = user();
		String card = card(api, 4, 10, 100000);
		String id = tx(api, cardExpense(card, "Compra", 1000, "2026-12-03"));

		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("date", "2026-12-05"))
			.andExpect(jsonPath("$[0].invoiceMonth").value("2027-01"));
		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("date", "2026-12-01", "invoiceMonth", "2027-03"))
			.andExpect(jsonPath("$[0].invoiceMonth").value("2027-03"));
		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("invoiceMonth", "2027-02"))
			.andExpect(jsonPath("$[0].invoiceMonth").value("2027-02"));
	}

	@Test
	void patchValidatesWhatItChanges() throws Exception {
		ApiTestSupport api = user();
		String id = tx(api, expense(account(api, "Itau"), "Café", 500, "2026-12-01"));

		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("description", " ")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Informe uma descrição."));
		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("amountCents", 0)).andExpect(status().isBadRequest());
		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("categoryId", UUID.randomUUID().toString()))
			.andExpect(status().isBadRequest());
		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("accountId", UUID.randomUUID().toString()))
			.andExpect(status().isBadRequest());
		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("cardId", UUID.randomUUID().toString()))
			.andExpect(status().isBadRequest());
		api.call(HttpMethod.PATCH, "/transactions/" + id, "{\"toAccountId\":\"" + UUID.randomUUID() + "\"}")
			.andExpect(status().isBadRequest());
		api.call(HttpMethod.PATCH, "/transactions/" + id + "?scope=SOME", Map.of("description", "x")).andExpect(status().isBadRequest());
	}

	@Test
	void aTransferKeepsItsSignAndCannotBecomeASelfTransfer() throws Exception {
		ApiTestSupport api = user();
		String from = account(api, "A");
		String to = account(api, "B");
		Map<String, Object> body = expense(from, "Mover", 1000, "2026-12-02");
		body.put("kind", "TRANSFER");
		body.put("toAccountId", to);
		String id = tx(api, body);

		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("amountCents", 2500))
			.andExpect(jsonPath("$[0].amountCents").value(2500));
		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("toAccountId", from)).andExpect(status().isBadRequest());
	}

	@Test
	void aBillPaymentCannotChangeOriginButKeepsItsNegativeSignWhenEdited() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 100000);
		String payment = api.read(api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2026-12/payments",
			Map.of("accountId", account, "amountCents", 5000, "date", "2026-12-07")), "/id");

		api.call(HttpMethod.PATCH, "/transactions/" + payment, Map.of("accountId", account)).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("Edite o pagamento pela fatura do cartão."));
		api.call(HttpMethod.PATCH, "/transactions/" + payment, Map.of("amountCents", 700))
			.andExpect(jsonPath("$[0].amountCents").value(-700));
	}

	@Test
	void deletesTheWholeSeriesTheFutureOrOneRow() throws Exception {
		ApiTestSupport api = user();
		String card = card(api, 4, 10, 100000);
		List<String> ten = ids(api, installments(cardExpense(card, "Teclado", 43410, "2026-03-02"), 10));

		api.call(HttpMethod.DELETE, "/transactions/" + ten.get(4) + "?scope=FUTURE").andExpect(status().isOk()).andExpect(jsonPath("$.deleted").value(6));
		api.call(HttpMethod.GET, "/transactions/" + ten.get(3)).andExpect(status().isOk());
		api.call(HttpMethod.GET, "/transactions/" + ten.get(4)).andExpect(status().isNotFound());
		api.call(HttpMethod.GET, "/transactions/" + ten.get(9)).andExpect(status().isNotFound());

		api.call(HttpMethod.DELETE, "/transactions/" + ten.get(1)).andExpect(status().isOk()).andExpect(jsonPath("$.deleted").value(1));
		api.call(HttpMethod.GET, "/transactions/" + ten.get(0)).andExpect(status().isOk());
		api.call(HttpMethod.DELETE, "/transactions/" + ten.get(2) + "?scope=ALL").andExpect(status().isOk()).andExpect(jsonPath("$.deleted").value(3));
		api.call(HttpMethod.GET, "/transactions/" + ten.get(0)).andExpect(status().isNotFound());
		api.call(HttpMethod.DELETE, "/transactions/" + ten.get(0)).andExpect(status().isNotFound());
	}

	@Test
	void deletingARowOutsideASeriesIgnoresTheScope() throws Exception {
		ApiTestSupport api = user();
		String id = tx(api, expense(account(api, "Itau"), "Café", 500, "2026-12-01"));
		api.call(HttpMethod.DELETE, "/transactions/" + id + "?scope=ALL").andExpect(status().isOk())
			.andExpect(jsonPath("$.deleted").value(1));
	}

	@Test
	void marksAccountRowsPaidAndRefusesCardItems() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		Map<String, Object> body = expense(account, "Conta", 1000, "2026-12-01");
		body.put("paid", false);
		String id = tx(api, body);
		String card = card(api, 4, 10, 1000);
		String cardItem = tx(api, cardExpense(card, "Compra", 100, "2026-12-01"));

		api.call(HttpMethod.PATCH, "/transactions/" + id + "/paid", Map.of("paid", true))
			.andExpect(jsonPath("$.paid").value(true));
		assertThat(balance(api, account)).isEqualTo(-1000);
		api.call(HttpMethod.PATCH, "/transactions/" + id + "/paid", Map.of("paid", false))
			.andExpect(jsonPath("$.paid").value(false));
		api.call(HttpMethod.PATCH, "/transactions/" + cardItem + "/paid", Map.of("paid", false)).andExpect(status().isConflict());
		api.call(HttpMethod.PATCH, "/transactions/" + id + "/paid", "{}").andExpect(status().isBadRequest());
		api.call(HttpMethod.PATCH, "/transactions/" + UUID.randomUUID() + "/paid", Map.of("paid", true)).andExpect(status().isNotFound());
	}

	@Test
	void bulkActionsTouchTheSelection() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 1000);
		String category = api.create("/categories", Map.of("name", "Casa", "kind", "EXPENSE", "color", "aa", "icon", "home"));
		Map<String, Object> unpaid = expense(account, "A", 100, "2026-12-01");
		unpaid.put("paid", false);
		String a = tx(api, unpaid);
		String b = tx(api, income(account, "B", 100, "2026-12-01"));
		String c = tx(api, cardExpense(card, "C", 100, "2026-12-01"));
		Map<String, Object> transfer = expense(account, "T", 100, "2026-12-01");
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", account(api, "Other"));
		String t = tx(api, transfer);

		api.call(HttpMethod.POST, "/transactions/bulk", Map.of("ids", List.of(a, c), "operation", "PAID"))
			.andExpect(jsonPath("$.processed").value(2));
		api.call(HttpMethod.GET, "/transactions/" + a).andExpect(jsonPath("$.transaction.paid").value(true));
		api.call(HttpMethod.POST, "/transactions/bulk", Map.of("ids", List.of(a, c), "operation", "UNPAID"));
		api.call(HttpMethod.GET, "/transactions/" + a).andExpect(jsonPath("$.transaction.paid").value(false));
		// the card item is not touched by paid/unpaid
		api.call(HttpMethod.GET, "/transactions/" + c).andExpect(jsonPath("$.transaction.paid").value(true));

		Map<String, Object> setCategory = new HashMap<>(Map.of("ids", List.of(a, b, c, t), "operation", "SET_CATEGORY"));
		setCategory.put("categoryId", category);
		api.call(HttpMethod.POST, "/transactions/bulk", setCategory).andExpect(status().isOk());
		for (String changed : List.of(a, b, c)) {
			api.call(HttpMethod.GET, "/transactions/" + changed).andExpect(jsonPath("$.transaction.categoryId").value(category));
		}
		api.call(HttpMethod.GET, "/transactions/" + t).andExpect(jsonPath("$.transaction.categoryId").doesNotExist());
		setCategory.put("categoryId", UUID.randomUUID().toString());
		api.call(HttpMethod.POST, "/transactions/bulk", setCategory).andExpect(status().isBadRequest());
		setCategory.put("categoryId", null);
		api.call(HttpMethod.POST, "/transactions/bulk", setCategory).andExpect(status().isOk());
		api.call(HttpMethod.GET, "/transactions/" + a).andExpect(jsonPath("$.transaction.categoryId").doesNotExist());

		api.call(HttpMethod.POST, "/transactions/bulk", Map.of("ids", List.of(a, b), "operation", "DELETE"))
			.andExpect(jsonPath("$.processed").value(2));
		api.call(HttpMethod.GET, "/transactions/" + a).andExpect(status().isNotFound());
		api.call(HttpMethod.POST, "/transactions/bulk", Map.of("ids", List.of(c, UUID.randomUUID().toString()), "operation", "DELETE"))
			.andExpect(status().isNotFound());
		api.call(HttpMethod.GET, "/transactions/" + c).andExpect(status().isOk());
		api.call(HttpMethod.POST, "/transactions/bulk", "{\"operation\":\"PAID\"}").andExpect(status().isBadRequest());
	}

	@Test
	void duplicatesOneOccurrenceOutsideTheSeriesWithItsTagsAndInvoice() throws Exception {
		ApiTestSupport api = user();
		String card = card(api, 4, 10, 100000);
		String tag = api.create("/tags", Map.of("name", "Casa"));
		Map<String, Object> body = installments(cardExpense(card, "TV", 30000, "2026-12-01"), 3);
		body.put("tagIds", List.of(tag));
		List<String> ids = ids(api, body);

		var copy = api.call(HttpMethod.POST, "/transactions/" + ids.get(1) + "/duplicates", null)
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.description").value("TV"))
			.andExpect(jsonPath("$.amountCents").value(-10000))
			.andExpect(jsonPath("$.date").value("2027-01-01"))
			.andExpect(jsonPath("$.invoiceMonth").value("2027-01"))
			.andExpect(jsonPath("$.seriesId").doesNotExist())
			.andExpect(jsonPath("$.installmentTotal").doesNotExist())
			.andExpect(jsonPath("$.tagIds[0]").value(tag));
		assertThat(copy.andReturn().getResponse().getHeader("Location")).startsWith("/transactions/");
		api.call(HttpMethod.GET, "/tags/" + tag).andExpect(jsonPath("$.usage").value(4));
	}

	@Test
	void billPaymentsAndUnknownRowsCannotBeDuplicated() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 100000);
		String payment = api.read(api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2026-12/payments",
			Map.of("accountId", account, "amountCents", 5000, "date", "2026-12-07")), "/id");

		api.call(HttpMethod.POST, "/transactions/" + payment + "/duplicates", null).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("Pagamentos de fatura não podem ser duplicados."));
		api.call(HttpMethod.POST, "/transactions/" + UUID.randomUUID() + "/duplicates", null).andExpect(status().isNotFound());
	}

	@Test
	void givesTheNeighborsOfAnOccurrenceInItsSeries() throws Exception {
		ApiTestSupport api = user();
		List<String> ids = ids(api, installments(expense(account(api, "Itau"), "TV", 30000, "2026-12-01"), 3));

		api.call(HttpMethod.GET, "/transactions/" + ids.get(1))
			.andExpect(jsonPath("$.transaction.id").value(ids.get(1)))
			.andExpect(jsonPath("$.transaction.installmentNumber").value(2))
			.andExpect(jsonPath("$.transaction.periodicity").value("MONTHLY"))
			.andExpect(jsonPath("$.previousId").value(ids.get(0)))
			.andExpect(jsonPath("$.nextId").value(ids.get(2)));
		api.call(HttpMethod.GET, "/transactions/" + ids.get(0)).andExpect(jsonPath("$.previousId").doesNotExist());
		api.call(HttpMethod.GET, "/transactions/" + ids.get(2)).andExpect(jsonPath("$.nextId").doesNotExist());
		String single = tx(api, expense(account(api, "Other"), "Café", 500, "2026-12-01"));
		api.call(HttpMethod.GET, "/transactions/" + single).andExpect(jsonPath("$.previousId").doesNotExist())
			.andExpect(jsonPath("$.nextId").doesNotExist());
		api.call(HttpMethod.GET, "/transactions/" + UUID.randomUUID()).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.detail").value("Lançamento não encontrado."));
	}

}
