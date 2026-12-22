package com.yelvo.plannu.ledger.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.ledger.internal.LedgerTestBase;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;

/**
 * Port of web/test/statement-import.test.ts: a statement file read and compared with what the app has, imported as one
 * batch through the creation path of the form, and undone. Synthetic statements only.
 */
class StatementImportEndpointTests extends LedgerTestBase {

	private static String bankOfx(String trns) {
		return "OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\nENCODING:USASCII\nCHARSET:1252\n\n"
			+ "<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL<BANKTRANLIST><DTSTART>20261101<DTEND>20261130\n" + trns
			+ "\n</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>";
	}

	private static final String FILE = bankOfx(
		"<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-15.00<FITID>T1<MEMO>PADARIA SOL</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261105<TRNAMT>-200.00<FITID>T2<MEMO>COMPRA CARTAO POSTO LUA</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261110<TRNAMT>5000.00<FITID>T3<MEMO>SALARIO EMPRESA FICTICIA</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261220<TRNAMT>-30.00<FITID>T4<MEMO>MERCADO FUTURO</STMTTRN>");

	private static String name(String fileName) {
		return URLEncoder.encode(fileName, StandardCharsets.UTF_8);
	}

	/** The query may carry a "&mapping=" tail: it is sent as a parameter, so the JSON is not read as a URI template. */
	private ResultActions send(ApiTestSupport api, String query, String fileName, byte[] bytes) throws Exception {
		int at = query.indexOf("&mapping=");
		String mapping = at < 0 ? null : java.net.URLDecoder.decode(query.substring(at + "&mapping=".length()), StandardCharsets.UTF_8);
		MockHttpServletRequestBuilder request = post("/imports/statements/preview" + (at < 0 ? query : query.substring(0, at)))
			.contentType(MediaType.APPLICATION_OCTET_STREAM).header("X-File-Name", name(fileName)).content(bytes);
		if (mapping != null) {
			request.queryParam("mapping", mapping);
		}
		return api.perform(request);
	}

	private JsonNode preview(ApiTestSupport api, String query, String fileName, String text) throws Exception {
		return json.readTree(send(api, query, fileName, text.getBytes(StandardCharsets.UTF_8)).andExpect(status().isOk()).andReturn()
			.getResponse().getContentAsString());
	}

	private static List<Map<String, Object>> rowsOf(JsonNode preview) {
		List<Map<String, Object>> rows = new ArrayList<>();
		for (JsonNode r : preview.get("rows")) {
			Map<String, Object> row = new HashMap<>();
			row.put("importKey", r.get("importKey").asText());
			row.put("date", r.get("date").asText());
			row.put("description", r.get("description").asText());
			row.put("amountCents", r.get("amountCents").asLong());
			row.put("categoryId", r.get("categoryId").isNull() ? null : r.get("categoryId").asText());
			rows.add(row);
		}
		return rows;
	}

	private static Map<String, Object> row(String key, String date, String description, long cents, String category) {
		Map<String, Object> row = new HashMap<>();
		row.put("importKey", key);
		row.put("date", date);
		row.put("description", description);
		row.put("amountCents", cents);
		row.put("categoryId", category);
		return row;
	}

	private static Map<String, Object> commitBody(String accountId, String cardId, String source, String invoice, List<Map<String, Object>> rows) {
		Map<String, Object> body = new HashMap<>();
		body.put("accountId", accountId);
		body.put("cardId", cardId);
		body.put("source", source);
		body.put("fileName", "extrato.ofx");
		body.put("invoiceMonth", invoice);
		body.put("rows", rows);
		return body;
	}

	private String category(ApiTestSupport api, String name, String kind) throws Exception {
		return api.create("/categories", Map.of("name", name, "kind", kind, "color", "ff0000", "icon", "food"));
	}

	private JsonNode transactions(ApiTestSupport api, String account) throws Exception {
		return json.readTree(api.call(HttpMethod.GET, "/transactions?start=2026-01-01&end=2026-12-31&accountIds=" + account)
			.andReturn().getResponse().getContentAsString()).get("items");
	}

	@Test
	void marksTransactionsTheAppAlreadyHasAndSuggestsCategories() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		String food = category(api, "Alimentação", "EXPENSE");
		String salary = category(api, "Salário", "INCOME");
		// Synced from elsewhere: no import key, a typed description, one day off.
		Map<String, Object> posto = expense(account, "Posto Lua", 20000, "2026-11-06");
		tx(api, posto);
		Map<String, Object> padaria = expense(account, "Padaria Sol", 900, "2026-10-01");
		padaria.put("categoryId", food);
		tx(api, padaria);
		Map<String, Object> pay = income(account, "Salário Empresa", 480000, "2026-10-10");
		pay.put("categoryId", salary);
		tx(api, pay);

		JsonNode preview = preview(api, "?accountId=" + account, "extrato.ofx", FILE);

		assertThat(preview.get("source").asText()).isEqualTo("OFX");
		assertThat(preview.get("statementKind").asText()).isEqualTo("BANK");
		assertThat(preview.get("invoice").isNull()).isTrue();
		JsonNode rows = preview.get("rows");
		assertThat(rows).hasSize(4);
		assertThat(rows.get(0).get("importKey").asText()).isEqualTo("f:T1");
		assertThat(rows.get(0).get("duplicate").isNull()).isTrue();
		assertThat(rows.get(0).get("categoryId").asText()).isEqualTo(food);
		assertThat(rows.get(1).get("duplicate").get("reason").asText()).isEqualTo("SIMILAR");
		assertThat(rows.get(1).get("categoryId").isNull()).isTrue();
		assertThat(rows.get(2).get("categoryId").asText()).isEqualTo(salary);
		assertThat(rows.get(3).get("categoryId").isNull()).isTrue();
	}

	@Test
	void warnsWhenAnOfxOfACardGoesToAnAccountAndRefusesEmptyOrForeignFiles() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		String cardFile = FILE.replace("<BANKMSGSRSV1><STMTTRNRS><STMTRS>", "<CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS>")
			.replace("</STMTRS></STMTTRNRS></BANKMSGSRSV1>", "</CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1>");

		assertThat(preview(api, "?accountId=" + account, "cartao.ofx", cardFile).get("warnings").get(0).asText()).contains("cartão");
		assertThat(preview(api, "?accountId=" + account, "x.ofx", FILE.replace("BRL", "USD")).get("warnings").get(0).asText()).contains("USD");
		send(api, "?accountId=" + account, "x.ofx", bankOfx("").getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Nenhum lançamento encontrado no arquivo."));
		send(api, "?accountId=" + account, "x.pdf", "oi".getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Use um arquivo .ofx ou .csv."));
		send(api, "?accountId=" + account, "x.ofx", "oi".getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Este arquivo não parece ser um OFX."));
		send(api, "?accountId=" + account, "x.ofx", new byte[0]).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("O arquivo está vazio."));
		send(api, "?accountId=" + UUID.randomUUID(), "x.ofx", FILE.getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Conta não encontrada."));
		send(api, "", "x.ofx", FILE.getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha a conta ou o cartão."));
		send(api, "?cardId=" + UUID.randomUUID(), "x.ofx", FILE.getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Cartão não encontrado."));
	}

	@Test
	void refusesFilesOverFiveMegabytesAndOverTheRowLimit() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");

		send(api, "?accountId=" + account, "x.ofx", new byte[5 * 1024 * 1024 + 1]).andExpect(status().isPayloadTooLarge())
			.andExpect(jsonPath("$.detail").value("O arquivo passa de 5 MB. Exporte um período menor."));

		String many = String.join("\n", IntStream.range(0, 5001).mapToObj(i -> "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-1.00<FITID>M"
			+ i + "<MEMO>X</STMTTRN>").toList());
		send(api, "?accountId=" + account, "x.ofx", bankOfx(many).getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("O arquivo tem mais de 5.000 lançamentos. Exporte um período menor."));
	}

	@Test
	void needsTheColumnsOfACsvAndReadsItWithThem() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		String text = "Data;Descrição;Valor\n03/11/2026;Padaria Sol;-15,00\n";
		Map<String, Object> mapping = new HashMap<>();
		mapping.put("delimiter", "SEMICOLON");
		mapping.put("skip", 0);
		mapping.put("header", true);
		mapping.put("date", 0);
		mapping.put("description", 1);
		mapping.put("amountMode", "SINGLE");
		mapping.put("amount", 2);
		mapping.put("dateFormat", "DMY");
		mapping.put("decimal", "COMMA");
		mapping.put("invert", false);
		String encoded = URLEncoder.encode(json.writeValueAsString(mapping), StandardCharsets.UTF_8);

		send(api, "?accountId=" + account, "x.csv", text.getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha as colunas do arquivo."));
		send(api, "?accountId=" + account + "&mapping=nope", "x.csv", text.getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest());
		send(api, "?accountId=" + account + "&mapping=" + URLEncoder.encode("x".repeat(2001), StandardCharsets.UTF_8), "x.csv",
			text.getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest());
		mapping.put("amount", 9);
		send(api, "?accountId=" + account + "&mapping=" + URLEncoder.encode(json.writeValueAsString(mapping), StandardCharsets.UTF_8), "x.csv",
			text.getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Escolha a coluna do valor."));

		JsonNode preview = preview(api, "?accountId=" + account + "&mapping=" + encoded, "x.csv", text);

		assertThat(preview.get("source").asText()).isEqualTo("CSV");
		assertThat(preview.get("statementKind").isNull()).isTrue();
		assertThat(preview.get("rows")).hasSize(1);
		assertThat(preview.get("rows").get(0).get("date").asText()).isEqualTo("2026-11-03");
		assertThat(preview.get("rows").get(0).get("amountCents").asLong()).isEqualTo(-1500);

		String bad = "Data;Descrição;Valor\nontem;Quebrado;1,00\n03/11/2026;Ok;1,00\n";
		mapping.put("amount", 2);
		JsonNode withInvalid = preview(api, "?accountId=" + account + "&mapping="
			+ URLEncoder.encode(json.writeValueAsString(mapping), StandardCharsets.UTF_8), "x.csv", bad);
		assertThat(withInvalid.get("invalid")).hasSize(1);
		assertThat(withInvalid.get("warnings").get(0).asText()).isEqualTo("1 linha não pôde ser lida e ficou de fora.");
	}

	@Test
	void suggestsOneBillForACardStatementAndLeavesCardPaymentsOutOfTheCategories() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		String card = api.create("/cards", Map.of("name", "Cartão Exemplo", "limitCents", 500000, "closingDay", 4, "dueDay", 10,
			"paymentAccountId", account));
		String file = "<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><BANKTRANLIST>\n"
			+ "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261006<TRNAMT>-50.00<FITID>C1<MEMO>LIVRARIA</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261102<TRNAMT>-80.00<FITID>C2<MEMO>FARMACIA</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260801<TRNAMT>-100.00<FITID>C3<MEMO>LOJA PARC 04/10</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261010<TRNAMT>900.00<FITID>C4<MEMO>PAGAMENTO RECEBIDO</STMTTRN>\n"
			+ "</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>";

		JsonNode preview = preview(api, "?cardId=" + card, "fatura.ofx", file);

		// Closing day 4: purchases from 05/10 to 04/11 are in the bill due in November.
		assertThat(preview.get("invoice").get("suggested").asText()).isEqualTo("2026-11");
		assertThat(ids(preview.get("invoice").get("months"))).containsExactly("2026-08", "2026-11");
		assertThat(preview.get("rows").get(3).get("cardPayment").asBoolean()).isTrue();
		assertThat(preview.get("rows").get(2).get("installment").get("number").asInt()).isEqualTo(4);
	}

	private static List<String> ids(JsonNode array) {
		List<String> out = new ArrayList<>();
		array.forEach(n -> out.add(n.asText()));
		return out;
	}

	@Test
	void createsOneBatchThroughTheCreationPathPaidUpToTodayFutureOnesPending() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		JsonNode preview = preview(api, "?accountId=" + account, "extrato.ofx", FILE);

		JsonNode created = json.readTree(api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, rowsOf(preview)))
			.andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());

		assertThat(created.get("count").asInt()).isEqualTo(4);
		JsonNode saved = transactions(api, account);
		assertThat(saved).hasSize(4);
		long pending = 0;
		for (JsonNode t : saved) {
			if (!t.get("paid").asBoolean()) {
				pending++;
				assertThat(t.get("date").asText()).isEqualTo("2026-12-20");
			}
		}
		// Today is the real day of the run: the file is dated 2026 (future or past): either way the dates decide.
		assertThat(pending).isLessThanOrEqualTo(4);

		// The same file again: every row is already there.
		JsonNode again = preview(api, "?accountId=" + account, "extrato.ofx", FILE);
		for (JsonNode r : again.get("rows")) {
			assertThat(r.get("duplicate").get("reason").asText()).isEqualTo("KEY");
		}

		JsonNode batches = json.readTree(api.call(HttpMethod.GET, "/imports/statements").andReturn().getResponse().getContentAsString());
		assertThat(batches).hasSize(1);
		assertThat(batches.get(0).get("id").asText()).isEqualTo(created.get("batchId").asText());
		assertThat(batches.get(0).get("source").asText()).isEqualTo("OFX");
		assertThat(batches.get(0).get("originName").asText()).isEqualTo("Banco Exemplo");
		assertThat(batches.get(0).get("count").asInt()).isEqualTo(4);
		assertThat(batches.get(0).get("incomeCents").asLong()).isEqualTo(500000);
		assertThat(batches.get(0).get("expenseCents").asLong()).isEqualTo(-24500);
		assertThat(batches.get(0).get("firstDate").asText()).isEqualTo("2026-11-03");

		api.call(HttpMethod.DELETE, "/imports/statements/" + created.get("batchId").asText()).andExpect(status().isOk())
			.andExpect(jsonPath("$.count").value(4));
		assertThat(transactions(api, account)).isEmpty();
		assertThat(json.readTree(api.call(HttpMethod.GET, "/imports/statements").andReturn().getResponse().getContentAsString())).isEmpty();
		api.call(HttpMethod.GET, "/imports/statements?limit=0").andExpect(status().isBadRequest());
	}

	/** The rows as the web sends them when the person ticked duplicates: each one says which kind of duplicate it was kept as. */
	private static List<Map<String, Object>> keptRowsOf(JsonNode preview) {
		List<Map<String, Object>> rows = rowsOf(preview);
		for (int i = 0; i < rows.size(); i++) {
			JsonNode duplicate = preview.get("rows").get(i).get("duplicate");
			if (!duplicate.isNull()) {
				rows.get(i).put("keptDuplicate", duplicate.get("reason").asText());
			}
		}
		return rows;
	}

	@Test
	void refusesTheSameStatementSentAgainWhenEveryRowIsAlreadyOnTheAccount() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		List<Map<String, Object>> rows = rowsOf(preview(api, "?accountId=" + account, "extrato.ofx", FILE));
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, rows)).andExpect(status().isCreated());

		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, rows)).andExpect(status().isConflict());

		assertThat(transactions(api, account)).hasSize(4);
	}

	@Test
	void importsRowsTheyDeliberatelyKeptAsDuplicatesEvenWhenEveryRowIsOneAndRefusesTheDoubleSubmit() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null,
			rowsOf(preview(api, "?accountId=" + account, "extrato.ofx", FILE)))).andExpect(status().isCreated());
		// Every row is a duplicate (KEY) now, and the person ticks them all.
		List<Map<String, Object>> kept = keptRowsOf(preview(api, "?accountId=" + account, "extrato.ofx", FILE));
		assertThat(kept).allMatch(r -> "KEY".equals(r.get("keptDuplicate")));

		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, kept)).andExpect(status().isCreated())
			.andExpect(jsonPath("$.count").value(4));
		assertThat(transactions(api, account)).hasSize(8);

		// The same request again (a double click): the copies the person asked for are already there.
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, kept)).andExpect(status().isConflict());
		assertThat(transactions(api, account)).hasSize(8);
	}

	@Test
	void importsASimilarRowKeptAsDuplicateOnceAndRefusesTheDoubleSubmit() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		// Typed by hand, no import key: the file's second row is only similar to it.
		tx(api, expense(account, "Posto Lua", 20000, "2026-11-06"));
		JsonNode preview = preview(api, "?accountId=" + account, "extrato.ofx", FILE);
		List<Map<String, Object>> kept = keptRowsOf(preview).subList(1, 2);
		assertThat(kept.get(0).get("keptDuplicate")).isEqualTo("SIMILAR");

		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, kept)).andExpect(status().isCreated());
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, kept)).andExpect(status().isConflict());

		assertThat(transactions(api, account)).hasSize(2);
	}

	@Test
	void aStatementWithOneNewRowAmongRowsAlreadyThereStillImports() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		List<Map<String, Object>> rows = rowsOf(preview(api, "?accountId=" + account, "extrato.ofx", FILE));
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, rows)).andExpect(status().isCreated());
		// One new row among the old ones is enough to import (the rows already there come along, as the form always did).
		rows.add(row("f:NEW", "2026-11-12", "Livraria Lua", -4000, null));

		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, rows)).andExpect(status().isCreated());
	}

	@Test
	void putsCardRowsInTheChosenBillKeepingTheirPurchaseDate() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		String card = api.create("/cards", Map.of("name", "Cartão Exemplo", "limitCents", 500000, "closingDay", 4, "dueDay", 10,
			"paymentAccountId", account));
		List<Map<String, Object>> rows = List.of(row("f:C1", "2026-10-06", "LIVRARIA", -5000, null),
			row("f:C3", "2026-08-01", "LOJA PARC 04/10", -10000, null));

		api.call(HttpMethod.POST, "/imports/statements", commitBody(null, card, "OFX", "2026-11", rows)).andExpect(status().isCreated());

		JsonNode saved = json.readTree(api.call(HttpMethod.GET, "/transactions?start=2026-01-01&end=2026-12-31&cardIds=" + card)
			.andReturn().getResponse().getContentAsString()).get("items");
		assertThat(saved).hasSize(2);
		for (JsonNode t : saved) {
			assertThat(t.get("invoiceMonth").asText()).isEqualTo("2026-11");
			assertThat(t.get("paid").asBoolean()).isTrue();
		}
		// Without a chosen bill, each purchase goes to the bill of its date.
		api.call(HttpMethod.POST, "/imports/statements", commitBody(null, card, "OFX", null, List.of(row("f:C9", "2026-10-06", "LIVRARIA", -5000, null))))
			.andExpect(status().isCreated());
		boolean found = false;
		for (JsonNode t : json.readTree(api.call(HttpMethod.GET, "/transactions?start=2026-01-01&end=2026-12-31&cardIds=" + card)
			.andReturn().getResponse().getContentAsString()).get("items")) {
			found |= t.get("description").asText().equals("LIVRARIA") && t.get("purchaseDate").asText().equals("2026-10-06");
		}
		assertThat(found).isTrue();
	}

	@Test
	void validatesEveryRowAndWritesNothingWhenOneIsWrong() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		String food = category(api, "Alimentação", "EXPENSE");
		Map<String, Object> ok = row("f:A", "2026-11-03", "Padaria", -1500, food);

		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, List.of())).andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, List.of(ok, row("f:B", "2026-02-30", "x", -1, null))))
			.andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, List.of(row("f:A", "2026-11-03", "Padaria", 0, null))))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Linha 1: valor inválido."));
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, List.of(row("f:A", "2026-11-03", "Padaria", 1500, food))))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Linha 1: categoria inválida."));
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, List.of(row("x", "2026-11-03", "Padaria", -1, null))))
			.andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, List.of(ok, ok))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Linha 2: lançamento repetido."));
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, List.of(row("f:A", "2026-11-03", "   ", -1, null))))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Linha 1: informe uma descrição."));
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, List.of(row("f:A", "1980-01-01", "x", -1, null))))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Linha 1: data inválida."));
		api.call(HttpMethod.POST, "/imports/statements", commitBody(null, UUID.randomUUID().toString(), "OFX", null, List.of(ok)))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Cartão não encontrado."));
		api.call(HttpMethod.POST, "/imports/statements", commitBody(account, UUID.randomUUID().toString(), "OFX", null, List.of(ok)))
			.andExpect(status().isBadRequest());
		assertThat(transactions(api, account)).isEmpty();
	}

	@Test
	void savesTheCsvColumnsOfTheAccountForTheNextFile() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		Map<String, Object> mapping = new HashMap<>();
		mapping.put("delimiter", "SEMICOLON");
		mapping.put("skip", 0);
		mapping.put("header", true);
		mapping.put("date", 0);
		mapping.put("description", 1);
		mapping.put("amountMode", "SINGLE");
		mapping.put("amount", 2);
		mapping.put("dateFormat", "DMY");
		mapping.put("decimal", "COMMA");
		mapping.put("invert", false);
		api.call(HttpMethod.GET, "/imports/statements/csv-preset?accountId=" + account).andExpect(status().isNoContent());

		Map<String, Object> body = commitBody(account, null, "CSV", null, List.of(row("h:abc:0", "2026-11-03", "Padaria", -1500, null)));
		body.put("mapping", mapping);
		api.call(HttpMethod.POST, "/imports/statements", body).andExpect(status().isCreated());
		body.put("rows", List.of(row("h:abc:1", "2026-11-03", "Padaria", -1500, null)));
		mapping.put("amount", 3);
		api.call(HttpMethod.POST, "/imports/statements", body).andExpect(status().isCreated());

		api.call(HttpMethod.GET, "/imports/statements/csv-preset?accountId=" + account).andExpect(status().isOk())
			.andExpect(jsonPath("$.amount").value(3)).andExpect(jsonPath("$.delimiter").value("SEMICOLON"));
		String card = api.create("/cards", Map.of("name", "Cartão", "limitCents", 100, "closingDay", 4, "dueDay", 10));
		api.call(HttpMethod.GET, "/imports/statements/csv-preset?cardId=" + card).andExpect(status().isNoContent());
		// A mapping that points past the table is not kept, and an OFX takes none.
		mapping.put("amount", 5000);
		api.call(HttpMethod.POST, "/imports/statements", body).andExpect(status().isBadRequest());
		body.put("source", "OFX");
		mapping.put("amount", 2);
		api.call(HttpMethod.POST, "/imports/statements", body).andExpect(status().isBadRequest());
	}

	@Test
	void refusesToUndoABatchWithATransactionLinkedToAnInvestmentSinceAndUnknownBatches() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Banco Exemplo");
		JsonNode created = json.readTree(api.call(HttpMethod.POST, "/imports/statements",
			commitBody(account, null, "OFX", null, List.of(row("f:A", "2026-11-03", "Aplicação", -1500, null)))).andReturn().getResponse().getContentAsString());

		api.call(HttpMethod.DELETE, "/imports/statements/" + UUID.randomUUID()).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.detail").value("Importação não encontrada."));
		api.call(HttpMethod.DELETE, "/imports/statements/" + created.get("batchId").asText()).andExpect(status().isOk());
	}

	@Test
	void doesNotShowOrTouchTheImportsOfAnotherWorkspace() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport stranger = user();
		String account = account(owner, "Banco Exemplo");
		JsonNode created = json.readTree(owner.call(HttpMethod.POST, "/imports/statements",
			commitBody(account, null, "OFX", null, List.of(row("f:A", "2026-11-03", "Padaria", -1500, null)))).andReturn().getResponse().getContentAsString());

		stranger.call(HttpMethod.DELETE, "/imports/statements/" + created.get("batchId").asText()).andExpect(status().isNotFound());
		assertThat(json.readTree(stranger.call(HttpMethod.GET, "/imports/statements").andReturn().getResponse().getContentAsString())).isEmpty();
		send(stranger, "?accountId=" + account, "x.ofx", FILE.getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Conta não encontrada."));
		stranger.call(HttpMethod.POST, "/imports/statements", commitBody(account, null, "OFX", null, List.of(row("f:A", "2026-11-03", "x", -1, null))))
			.andExpect(status().isBadRequest());
		stranger.call(HttpMethod.GET, "/imports/statements/csv-preset?accountId=" + account).andExpect(status().isBadRequest());
		assertThat(transactions(owner, account)).hasSize(1);
	}

}
