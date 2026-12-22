package com.yelvo.plannu.ledger.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.ledger.internal.LedgerTestBase;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/**
 * Card invoices, their summaries and bill payments (cardInvoices, cardSummary, payInvoice, updateInvoicePayment).
 */
class InvoiceEndpointTests extends LedgerTestBase {

	private static Map<String, Object> payment(String account, long cents, String date) {
		return Map.of("accountId", account, "amountCents", cents, "date", date);
	}

	@Test
	void anInvoiceIsTheSumOfTheItemsOfItsMonthWithItsDatesAndStatus() throws Exception {
		ApiTestSupport api = user();
		String card = card(api, 4, 10, 505000);
		tx(api, cardExpense(card, "Mercado", 10000, "2026-12-11"));
		tx(api, cardExpense(card, "Farmácia", 2500, "2026-12-20"));
		tx(api, cardExpense(card, "Antes do fechamento", 700, "2026-12-03"));

		api.call(HttpMethod.GET, "/cards/" + card + "/invoices")
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.length()").value(2))
			.andExpect(jsonPath("$[0].month").value("2026-12"))
			.andExpect(jsonPath("$[0].totalCents").value(-700))
			.andExpect(jsonPath("$[0].carriedCents").value(0))
			.andExpect(jsonPath("$[0].paidCents").value(0))
			.andExpect(jsonPath("$[0].closingDate").value("2026-12-04"))
			.andExpect(jsonPath("$[0].dueDate").value("2026-12-10"))
			.andExpect(jsonPath("$[1].month").value("2027-01"))
			.andExpect(jsonPath("$[1].totalCents").value(-12500))
			.andExpect(jsonPath("$[1].closingDate").value("2027-01-04"))
			.andExpect(jsonPath("$[1].dueDate").value("2027-01-10"));
	}

	@Test
	void aPartiallyPaidInvoiceCarriesTheDifferenceIntoTheNextOne() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 505000);
		tx(api, cardExpense(card, "Dezembro", 1000, "2026-11-20"));
		tx(api, cardExpense(card, "Janeiro", 500, "2026-12-20"));
		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2026-12/payments", payment(account, 400, "2026-12-10"))
			.andExpect(status().isCreated());

		// 2026-12: total -1000, paid 400 -> -600 goes on; it counts as settled (paid 400 + moved 600)
		api.call(HttpMethod.GET, "/cards/" + card + "/invoices")
			.andExpect(jsonPath("$[0].month").value("2026-12"))
			.andExpect(jsonPath("$[0].totalCents").value(-1000))
			.andExpect(jsonPath("$[0].paidCents").value(1000))
			.andExpect(jsonPath("$[0].movedCents").value(600))
			.andExpect(jsonPath("$[0].carriedCents").value(0))
			.andExpect(jsonPath("$[1].month").value("2027-01"))
			.andExpect(jsonPath("$[1].carriedCents").value(-600))
			.andExpect(jsonPath("$[1].totalCents").value(-1100))
			.andExpect(jsonPath("$[1].paidCents").value(0))
			.andExpect(jsonPath("$[1].movedCents").value(0));
	}

	@Test
	void readsTheInvoicesOfAMonthForEveryCardInOneCall() throws Exception {
		ApiTestSupport api = user();
		String first = card(api, 4, 10, 505000);
		String second = api.create("/cards", Map.of("name", "Second", "limitCents", 100000, "closingDay", 20, "dueDay", 27));
		String idle = api.create("/cards", Map.of("name", "Idle", "limitCents", 100000, "closingDay", 4, "dueDay", 10));
		tx(api, cardExpense(first, "Dezembro", 1000, "2026-11-20"));
		tx(api, cardExpense(first, "Janeiro", 500, "2026-12-20"));
		tx(api, cardExpense(second, "Outra", 300, "2026-12-10"));

		var december = json.readTree(api.call(HttpMethod.GET, "/cards/invoices?month=2026-12").andExpect(status().isOk())
			.andReturn().getResponse().getContentAsString());
		var cards = new java.util.HashSet<String>();
		december.forEach(i -> cards.add(i.get("cardId").asText()));
		org.assertj.core.api.Assertions.assertThat(cards).contains(first).doesNotContain(idle);
		// The same figures the card's own list gives for that month, carried balance included.
		var own = json.readTree(api.call(HttpMethod.GET, "/cards/" + first + "/invoices").andReturn().getResponse().getContentAsString());
		for (var invoice : december) {
			if (invoice.get("cardId").asText().equals(first)) {
				org.assertj.core.api.Assertions.assertThat(invoice).isEqualTo(own.get(0));
			}
		}
		api.call(HttpMethod.GET, "/cards/invoices?month=2031-01").andExpect(jsonPath("$.length()").value(0));
		api.call(HttpMethod.GET, "/cards/invoices").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/cards/invoices?month=nope").andExpect(status().isBadRequest());
		org.assertj.core.api.Assertions.assertThat(json.readTree(user().call(HttpMethod.GET, "/cards/invoices?month=2026-12")
			.andReturn().getResponse().getContentAsString())).isEmpty();
	}

	@Test
	void theInvoicesOfAMonthKeepTheArchivedCardsBills() throws Exception {
		ApiTestSupport api = user();
		String kept = card(api, 4, 10, 505000);
		String archived = api.create("/cards", Map.of("name", "Old", "limitCents", 100000, "closingDay", 4, "dueDay", 10));
		tx(api, cardExpense(kept, "Compra", 1000, "2026-11-20"));
		tx(api, cardExpense(archived, "Compra antiga", 700, "2026-11-20"));
		api.call(HttpMethod.PATCH, "/cards/" + archived, Map.of("archived", true)).andExpect(status().isOk());

		var december = json.readTree(api.call(HttpMethod.GET, "/cards/invoices?month=2026-12").andExpect(status().isOk())
			.andReturn().getResponse().getContentAsString());
		var cards = new java.util.HashSet<String>();
		december.forEach(i -> cards.add(i.get("cardId").asText()));
		org.assertj.core.api.Assertions.assertThat(cards).containsExactlyInAnyOrder(kept, archived);
	}

	@Test
	void anOverpaymentIsCarriedAsCredit() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 505000);
		tx(api, cardExpense(card, "Dezembro", 1000, "2026-11-20"));
		tx(api, cardExpense(card, "Janeiro", 500, "2026-12-20"));
		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2026-12/payments", payment(account, 1500, "2026-12-10"));

		api.call(HttpMethod.GET, "/cards/" + card + "/invoices")
			.andExpect(jsonPath("$[0].paidCents").value(1000))
			.andExpect(jsonPath("$[0].movedCents").value(-500))
			.andExpect(jsonPath("$[1].carriedCents").value(500))
			.andExpect(jsonPath("$[1].totalCents").value(0));
	}

	@Test
	void aBillPaymentCannotBeMarkedUnpaidBecauseItIsOnTheCard() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 505000);
		tx(api, cardExpense(card, "Compra", 1000, "2026-12-20"));
		String payment = api.read(api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2027-01/payments",
			payment(account, 1000, "2027-01-10")), "/id");

		api.call(HttpMethod.PATCH, "/transactions/" + payment + "/paid", Map.of("paid", false)).andExpect(status().isConflict());
		api.call(HttpMethod.GET, "/cards/" + card + "/invoices")
			.andExpect(jsonPath("$[0].paidCents").value(1000))
			.andExpect(jsonPath("$[0].status").value("PAID"));
	}

	@Test
	void listsTheItemsOfAnInvoiceWithPaymentsLast() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 505000);
		tx(api, cardExpense(card, "Antiga", 100, "2026-12-11"));
		tx(api, cardExpense(card, "Nova", 200, "2026-12-20"));
		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2027-01/payments", payment(account, 50, "2027-01-30"));
		tx(api, cardExpense(card, "Outra fatura", 300, "2027-02-01"));

		api.call(HttpMethod.GET, "/cards/" + card + "/invoices/2027-01/transactions")
			.andExpect(jsonPath("$.length()").value(3))
			.andExpect(jsonPath("$[0].description").value("Nova"))
			.andExpect(jsonPath("$[1].description").value("Antiga"))
			.andExpect(jsonPath("$[2].type").value("INVOICE_PAYMENT"));
		api.call(HttpMethod.GET, "/cards/" + card + "/invoices/2030-01/transactions").andExpect(jsonPath("$.length()").value(0));
		api.call(HttpMethod.GET, "/cards/" + card + "/invoices/2027-13/transactions").andExpect(status().isBadRequest());
	}

	@Test
	void payingAnInvoiceTakesMoneyOutOfTheAccountAndFilesItUnderTheSystemCategory() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 505000);

		var result = api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2027-01/payments", payment(account, 82500, "2027-01-10"))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.type").value("INVOICE_PAYMENT"))
			.andExpect(jsonPath("$.description").value("Pagamento de fatura"))
			.andExpect(jsonPath("$.amountCents").value(-82500))
			.andExpect(jsonPath("$.cardId").value(card))
			.andExpect(jsonPath("$.accountId").value(account))
			.andExpect(jsonPath("$.invoiceMonth").value("2027-01"))
			.andExpect(jsonPath("$.paid").value(true))
			.andReturn();
		String category = json.readTree(result.getResponse().getContentAsString()).at("/categoryId").asText();

		assertThat(balance(api, account)).isEqualTo(-82500);
		api.call(HttpMethod.GET, "/categories/" + category).andExpect(jsonPath("$.systemKey").value("invoice_payment"));
	}

	@Test
	void payingValidatesTheBody() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 505000);

		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2027-01/payments", payment(account, 0, "2027-01-10"))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.errors[0].message").value("Informe o valor pago."));
		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2027-01/payments", payment(UUID.randomUUID().toString(), 5, "2027-01-10"))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Conta não encontrada."));
		api.call(HttpMethod.POST, "/cards/" + UUID.randomUUID() + "/invoices/2027-01/payments", payment(account, 5, "2027-01-10"))
			.andExpect(status().isNotFound()).andExpect(jsonPath("$.detail").value("Cartão não encontrado."));
		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/janeiro/payments", payment(account, 5, "2027-01-10"))
			.andExpect(status().isBadRequest());
	}

	@Test
	void editsABillPaymentWithoutMovingItToAnotherBill() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String other = account(api, "Nubank");
		String card = card(api, 4, 10, 100000);
		String id = api.read(api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2026-12/payments", payment(account, 5000, "2026-12-07")), "/id");

		api.call(HttpMethod.PUT, "/transactions/" + id + "/invoice-payment", payment(other, 6000, "2026-12-20"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.cardId").value(card))
			.andExpect(jsonPath("$.invoiceMonth").value("2026-12"))
			.andExpect(jsonPath("$.accountId").value(other))
			.andExpect(jsonPath("$.amountCents").value(-6000))
			.andExpect(jsonPath("$.date").value("2026-12-20"))
			.andExpect(jsonPath("$.purchaseDate").value("2026-12-20"));
		assertThat(balance(api, account)).isZero();
		assertThat(balance(api, other)).isEqualTo(-6000);
	}

	@Test
	void refusesToEditAsAPaymentSomethingThatIsNotOne() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String id = tx(api, expense(account, "Café", 500, "2026-12-01"));

		api.call(HttpMethod.PUT, "/transactions/" + id + "/invoice-payment", payment(account, 1, "2026-12-01"))
			.andExpect(status().isNotFound()).andExpect(jsonPath("$.detail").value("Pagamento não encontrado."));
		api.call(HttpMethod.PUT, "/transactions/" + id + "/invoice-payment", payment(account, 0, "2026-12-01"))
			.andExpect(status().isBadRequest());
	}

	@Test
	void paymentsMustBeEditedWithAnExistingAccount() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 100000);
		String id = api.read(api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2026-12/payments", payment(account, 5000, "2026-12-07")), "/id");

		api.call(HttpMethod.PUT, "/transactions/" + id + "/invoice-payment", payment(UUID.randomUUID().toString(), 6000, "2026-12-20"))
			.andExpect(status().isBadRequest());
	}

	@Test
	void summarizesTheCurrentInvoiceAndTheAvailableLimit() throws Exception {
		ApiTestSupport api = user();
		LocalDate today = LocalDate.now(ZoneOffset.ofHours(-3));
		// a card whose cycle puts today's purchases on next month's invoice (closing day 1, due day 20)
		String card = card(api, 1, 20, 100000);
		YearMonth current = YearMonth.from(today.getDayOfMonth() >= 1 ? today.plusMonths(1) : today);
		tx(api, cardExpense(card, "Hoje", 30000, today.toString()));
		Map<String, Object> installments = cardExpense(card, "Parcelado", 60000, today.toString());
		installments.put("repeat", Map.of("mode", "INSTALLMENT", "count", 3, "periodicity", "MONTHLY"));
		tx(api, installments);
		Map<String, Object> fixed = cardExpense(card, "Streaming", 5000, today.toString());
		fixed.put("repeat", Map.of("mode", "FIXED", "periodicity", "MONTHLY"));
		tx(api, fixed);

		// current invoice: 30000 + 20000 (first installment) + 5000 (fixed); the 2 later installments hold limit
		// (40000), the later fixed charges do not
		api.call(HttpMethod.GET, "/cards/summaries")
			.andExpect(jsonPath("$.length()").value(1))
			.andExpect(jsonPath("$[0].id").value(card))
			.andExpect(jsonPath("$[0].limitCents").value(100000))
			.andExpect(jsonPath("$[0].closingDay").value(1))
			.andExpect(jsonPath("$[0].currentInvoice").value(current.toString()))
			.andExpect(jsonPath("$[0].currentTotalCents").value(-55000))
			.andExpect(jsonPath("$[0].currentPaidCents").value(0))
			.andExpect(jsonPath("$[0].availableCents").value(100000 - 55000 - 40000));
	}

	@Test
	void theOldestInvoiceStillOwingIsTheCurrentOne() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		LocalDate today = LocalDate.now(ZoneOffset.ofHours(-3));
		String card = card(api, 1, 20, 100000);
		String twoMonthsAgo = today.minusMonths(2).withDayOfMonth(15).toString();
		tx(api, cardExpense(card, "Velha", 10000, twoMonthsAgo));

		var owing = api.call(HttpMethod.GET, "/cards/summaries").andExpect(jsonPath("$[0].availableCents").value(90000));
		String shown = api.read(owing, "/0/currentInvoice");
		assertThat(YearMonth.parse(shown)).isBefore(YearMonth.from(today).plusMonths(1));
		api.call(HttpMethod.GET, "/cards/summaries").andExpect(jsonPath("$[0].currentTotalCents").value(-10000));

		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/" + shown + "/payments", payment(account, 10000, today.toString()));
		api.call(HttpMethod.GET, "/cards/summaries")
			.andExpect(jsonPath("$[0].availableCents").value(100000))
			.andExpect(jsonPath("$[0].currentTotalCents").value(0));
	}

	@Test
	void archivedCardsAreLeftOutOfTheSummariesButTheirInvoicesAreStillThere() throws Exception {
		ApiTestSupport api = user();
		String card = card(api, 4, 10, 100000);
		tx(api, cardExpense(card, "Compra", 100, "2026-12-11"));
		api.call(HttpMethod.PATCH, "/cards/" + card, Map.of("archived", true)).andExpect(status().isOk());

		api.call(HttpMethod.GET, "/cards/summaries").andExpect(jsonPath("$.length()").value(0));
		api.call(HttpMethod.GET, "/cards/" + card + "/invoices").andExpect(jsonPath("$.length()").value(1));
	}

	@Test
	void unknownCardsAreNotFound() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.GET, "/cards/" + UUID.randomUUID() + "/invoices").andExpect(status().isNotFound());
		api.call(HttpMethod.GET, "/cards/" + UUID.randomUUID() + "/invoices/2027-01/transactions").andExpect(status().isNotFound());
	}

}
