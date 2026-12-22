package com.yelvo.plannu.reports.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.reports.internal.ReportsFixture;
import com.yelvo.plannu.reports.internal.ReportsTestBase;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import tools.jackson.databind.JsonNode;

/**
 * "Exportar lançamentos" (web/src/app/api/export/route.ts) and "Exportar meus dados" (data-export.ts).
 */
class ExportEndpointTests extends ReportsTestBase {

	private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4};

	private ReportsFixture f;
	private ApiTestSupport api;

	@BeforeEach
	void arrange() throws Exception {
		f = new ReportsFixture(user());
		api = f.api;
		today("2026-12-14");
	}

	private String csv(ApiTestSupport who) throws Exception {
		MvcResult result = who.perform(MockMvcRequestBuilders.get("/export/transactions")).andExpect(status().isOk()).andReturn();
		assertThat(result.getResponse().getContentType()).startsWith("text/csv");
		assertThat(result.getResponse().getHeader("Content-Disposition")).isEqualTo("attachment; filename=\"plannu-lancamentos.csv\"");
		return result.getResponse().getContentAsString(StandardCharsets.UTF_8);
	}

	@Test
	void writesEveryTransactionAsExcelFriendlyCsv() throws Exception {
		String tag1 = api.create("/tags", Map.of("name", "trip"));
		String tag2 = api.create("/tags", Map.of("name", "work"));
		Map<String, Object> fuel = in(expense(f.checking, "Fuel; \"premium\"", 12345, "2026-12-02"), f.fuel);
		fuel.put("tagIds", List.of(tag1, tag2));
		fuel.put("notes", "line 1\nline 2");
		tx(api, fuel);
		tx(api, installments(in(cardExpense(f.card, "Watch", 30000, "2026-12-11"), f.car), 3));
		tx(api, in(income(f.savings, "Sale", 100, "2026-12-01"), f.sales));
		Map<String, Object> transfer = new HashMap<>(expense(f.checking, "Move", 5, "2026-12-03"));
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", f.savings);
		tx(api, transfer);
		tx(api, unpaid(expense(f.checking, "Pending", 1, "2026-12-04")));

		String[] lines = csv(api).split("\r\n");
		assertThat(lines[0]).isEqualTo("\uFEFFData;Data da compra;Descrição;Valor;Tipo;Pago;Conta;Conta destino;Cartão;Fatura;"
			+ "Categoria;Tags;Parcela;Observação");
		assertThat(lines[1]).isEqualTo("2026-12-01;2026-12-01;Sale;1,00;Receita;sim;Savings;;;;Faturamento;;;");
		assertThat(lines[2]).isEqualTo("2026-12-02;2026-12-02;\"Fuel; \"\"premium\"\"\";-123,45;Despesa;sim;Checking;;;;"
			+ "Carro > Gasolina;trip, work;;\"line 1\nline 2\"");
		assertThat(lines[3]).isEqualTo("2026-12-03;2026-12-03;Move;0,05;Transferência;sim;Checking;Savings;;;;;;");
		assertThat(lines[4]).isEqualTo("2026-12-04;2026-12-04;Pending;-0,01;Despesa;não;Checking;;;;;;;");
		assertThat(lines[5]).isEqualTo("2026-12-11;2026-12-11;Watch;-100,00;Despesa;sim;;;Card;2027-01;Carro;;1/3;");
		assertThat(lines[6]).isEqualTo("2027-01-11;2026-12-11;Watch;-100,00;Despesa;sim;;;Card;2027-02;Carro;;2/3;");
		assertThat(lines[7]).isEqualTo("2027-02-11;2026-12-11;Watch;-100,00;Despesa;sim;;;Card;2027-03;Carro;;3/3;");
		assertThat(lines).hasSize(8);
	}

	@Test
	void neutralizesSpreadsheetFormulasInTextCellsOnly() throws Exception {
		tx(api, in(expense(f.checking, "=HYPERLINK(\"http://evil\")", 100, "2026-12-02"), f.fuel));
		Map<String, Object> plus = in(expense(f.checking, "+cmd", 200, "2026-12-03"), f.fuel);
		plus.put("notes", "@SUM(A1)");
		tx(api, plus);
		tx(api, in(expense(f.checking, "-dash", 300, "2026-12-04"), f.fuel));

		String[] lines = csv(api).split("\r\n");
		assertThat(lines[1]).contains(";\"'=HYPERLINK(\"\"http://evil\"\")\";-1,00;");
		assertThat(lines[2]).contains(";'+cmd;-2,00;").endsWith(";'@SUM(A1)");
		assertThat(lines[3]).contains(";'-dash;-3,00;");
	}

	private Map<String, byte[]> archive(ApiTestSupport who) throws Exception {
		MvcResult result = who.perform(MockMvcRequestBuilders.get("/export/data")).andExpect(status().isOk()).andReturn();
		assertThat(result.getResponse().getContentType()).isEqualTo("application/zip");
		assertThat(result.getResponse().getHeader("Content-Disposition"))
			.isEqualTo("attachment; filename=\"plannu-meus-dados-2026-12-14.zip\"");
		Map<String, byte[]> entries = new LinkedHashMap<>();
		try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(result.getResponse().getContentAsByteArray()))) {
			for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
				entries.put(entry.getName(), zip.readAllBytes());
			}
		}
		return entries;
	}

	@Test
	void zipsEveryTableTheAttachmentsAndAReadme() throws Exception {
		String transaction = tx(api, in(expense(f.checking, "Groceries", 1000, "2026-12-10"), f.car));
		api.perform(post("/transactions/" + transaction + "/attachments").contentType(MediaType.APPLICATION_OCTET_STREAM)
			.header("X-File-Name", "receipt.png").content(PNG)).andExpect(status().isCreated());

		Map<String, byte[]> entries = archive(api);
		List<String> names = new ArrayList<>(entries.keySet());
		assertThat(names).contains("dados/accounts.json", "dados/transactions.json", "dados/attachments.json",
			"dados/preferences.json", "LEIA-ME.txt");
		assertThat(names).filteredOn(n -> n.startsWith("dados/")).hasSize(26).contains("dados/cancellation_feedback.json");

		JsonNode transactions = json.readTree(entries.get("dados/transactions.json"));
		assertThat(transactions).hasSize(1);
		assertThat(transactions.get(0).get("description").asText()).isEqualTo("Groceries");
		assertThat(transactions.get(0).get("amount_cents").asLong()).isEqualTo(-1000);
		assertThat(json.readTree(entries.get("dados/accounts.json"))).hasSize(2);
		assertThat(json.readTree(entries.get("dados/categories.json"))).hasSize(3);
		assertThat(json.readTree(entries.get("dados/budgets.json"))).isEmpty();

		JsonNode attachments = json.readTree(entries.get("dados/attachments.json"));
		assertThat(attachments).hasSize(1);
		// The key of the file in the store is the server's, not the person's.
		assertThat(attachments.get(0).has("storage_key")).isFalse();
		String file = "anexos/" + transaction + "/" + attachments.get(0).get("id").asText() + "-receipt.png";
		assertThat(entries).containsKey(file);
		assertThat(entries.get(file)).isEqualTo(PNG);

		String readme = new String(entries.get("LEIA-ME.txt"), StandardCharsets.UTF_8);
		assertThat(readme).contains("Exportação dos seus dados do Plannu").contains("transactions: 1\n").contains("accounts: 2\n")
			.contains("budgets: 0\n");
	}

	@Test
	void anEmptyWorkspaceExportsEmptyTablesAndNoFiles() throws Exception {
		Map<String, byte[]> entries = archive(user());
		assertThat(new String(entries.get("dados/transactions.json"), StandardCharsets.UTF_8)).isEqualTo("[]");
		assertThat(entries.keySet()).noneMatch(n -> n.startsWith("anexos/"));
	}

	@Test
	void anotherWorkspacesDataIsNeverIncluded() throws Exception {
		tx(api, in(expense(f.checking, "Secret", 1000, "2026-12-10"), f.car));
		ApiTestSupport other = user();
		assertThat(csv(other).split("\r\n")).hasSize(1);
		Map<String, byte[]> entries = archive(other);
		assertThat(entries.values().stream().map(b -> new String(b, StandardCharsets.UTF_8)))
			.noneMatch(text -> text.contains("Secret") || text.contains("Checking"));
	}

}
