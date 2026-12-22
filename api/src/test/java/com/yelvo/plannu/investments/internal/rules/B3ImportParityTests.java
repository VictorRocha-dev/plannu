package com.yelvo.plannu.investments.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import com.yelvo.plannu.investments.internal.dto.ExistingInvestment;
import com.yelvo.plannu.investments.internal.dto.ExistingMove;
import com.yelvo.plannu.investments.internal.dto.ImportPlan;
import com.yelvo.plannu.investments.internal.dto.PlannedAsset;
import com.yelvo.plannu.investments.internal.dto.PlannedKind;
import com.yelvo.plannu.investments.internal.dto.PlannedMove;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Port of web/test/b3-import.test.ts, with the same synthetic files, inputs and expected values. The reading of the sheets
 * (cells, layouts, xlsx) stays in the browser, which sends the rows: here the rows are built directly. What the browser
 * sends is checked by the wire tests.
 */
class B3ImportParityTests {

	private static final String BROKER = "CORRETORA EXEMPLO S/A";
	private static final DateTimeFormatter BR = DateTimeFormatter.ofPattern("dd/MM/yyyy");
	private static final LocalDate TODAY = LocalDate.parse("2026-12-15");
	private static final String LIQUIDATION = "Transferência - Liquidação";
	private static final String PETROBRAS = "PETR4 - PETROBRAS";

	private static final Map<String, ListedAsset> LIST = Map.of("PETR4", new ListedAsset(AssetClass.STOCK, "Petrobras"),
		"HGLG11", new ListedAsset(AssetClass.FII, "CSHG Logística"), "BOVA11", new ListedAsset(AssetClass.ETF, "iShares Ibovespa"));

	private static LocalDate br(String date) {
		return LocalDate.parse(date, BR);
	}

	private static Long cents(Double reais) {
		return reais == null ? null : Math.round(reais * 100);
	}

	private static RawRow mv(Direction direction, String date, String type, String product, Double quantity, Double price, Double total) {
		return mv(direction, date, type, product, quantity, price, total, BROKER);
	}

	private static RawRow mv(Direction direction, String date, String type, String product, Double quantity, Double price, Double total, String institution) {
		return new RawRow(ImportSource.MOVEMENT, 0, br(date), type, direction, product, institution, "", quantity, price, cents(total));
	}

	private static RawRow credit(String date, String type, String product, Double quantity, Double price, Double total) {
		return mv(Direction.IN, date, type, product, quantity, price, total);
	}

	private static RawRow debit(String date, String type, String product, Double quantity, Double price, Double total) {
		return mv(Direction.OUT, date, type, product, quantity, price, total);
	}

	private static RawRow tr(String date, String type, String code, double quantity, double price) {
		return tr(date, type, code, quantity, price, "Mercado à Vista");
	}

	private static RawRow tr(String date, String type, String code, double quantity, double price, String market) {
		return new RawRow(ImportSource.TRADE, 0, br(date), type, "Compra".equals(type) ? Direction.IN : Direction.OUT, code, BROKER, market, quantity, price,
			Math.round(quantity * price * 100));
	}

	private static List<RawRow> numbered(RawRow[] rows) {
		List<RawRow> out = new ArrayList<>();
		for (int i = 0; i < rows.length; i++) {
			RawRow r = rows[i];
			out.add(new RawRow(r.source(), i + 2, r.date(), r.type(), r.direction(), r.product(), r.institution(), r.market(), r.quantity(), r.price(),
				r.totalCents()));
		}
		return out;
	}

	private static ParsedFile movement(RawRow... rows) {
		return new ParsedFile("movimentacao.xlsx", FileLayout.MOVEMENT, numbered(rows), List.of(), 0);
	}

	private static ParsedFile trades(RawRow... rows) {
		return new ParsedFile("negociacao.xlsx", FileLayout.TRADE, numbered(rows), List.of(), 0);
	}

	private static ParsedFile position(String product, double quantity) {
		return new ParsedFile("posicao.xlsx", FileLayout.POSITION, List.of(), List.of(new PositionRow(2, product, BROKER, quantity)), 0);
	}

	private static ImportPlan plan(List<ParsedFile> files) {
		return plan(files, List.of(), Set.of());
	}

	private static ImportPlan plan(List<ParsedFile> files, List<ExistingInvestment> existing, Set<String> imported) {
		return B3Plan.buildPlan(files, new B3Plan.Context(LIST, existing, imported));
	}

	private static PlannedAsset assetOf(ImportPlan plan, String key) {
		return plan.assets().stream().filter(a -> a.key.equals(key)).findFirst().orElseThrow();
	}

	private static AssetOutcome outcomeOf(ImportPlan plan, String key) {
		return B3Plan.assetOutcome(assetOf(plan, key), new HashSet<>(plan.selected()));
	}

	private static ExistingMove stored(MoveKind kind, String date, Double quantity, long cents, String key) {
		return new ExistingMove(kind, LocalDate.parse(date), quantity, cents, key);
	}

	private static ExistingInvestment petr(ExistingMove... moves) {
		return new ExistingInvestment(UUID.randomUUID(), AssetClass.STOCK, "PETR4", "Petrobras", List.of(moves));
	}

	private static String firstBlocked(PlannedAsset asset) {
		return asset.blocked.values().iterator().next();
	}

	// ---- meaning

	private static RowKind kind(String type, Direction direction) {
		return B3Rows.classify(ImportSource.MOVEMENT, type, direction, "").kind();
	}

	@Test
	void classifiesTheB3Types() {
		assertThat(kind(LIQUIDATION, Direction.IN)).isEqualTo(RowKind.BUY);
		assertThat(kind(LIQUIDATION, Direction.OUT)).isEqualTo(RowKind.SELL);
		assertThat(kind("Transferência", Direction.IN)).isEqualTo(RowKind.TRANSFER);
		assertThat(kind("Rendimento", Direction.IN)).isEqualTo(RowKind.INCOME);
		assertThat(kind("Juros Sobre Capital Próprio", Direction.IN)).isEqualTo(RowKind.INCOME);
		assertThat(kind("Dividendo", Direction.OUT)).isEqualTo(RowKind.IGNORED);
		assertThat(kind("Bonificação em Ativos", Direction.IN)).isEqualTo(RowKind.ADJUST);
		assertThat(kind("Desdobro", Direction.IN)).isEqualTo(RowKind.ADJUST);
		assertThat(kind("Grupamento", Direction.OUT)).isEqualTo(RowKind.ADJUST);
		assertThat(kind("Fração em Ativos", Direction.OUT)).isEqualTo(RowKind.ADJUST);
		assertThat(kind("Leilão de Fração", Direction.IN)).isEqualTo(RowKind.FRACTION_SALE);
		assertThat(kind("Atualização", Direction.IN)).isEqualTo(RowKind.UPDATE);
		assertThat(kind("Direito de Subscrição", Direction.IN)).isEqualTo(RowKind.RIGHTS);
		assertThat(kind("Cessão de Direitos - Solicitada", Direction.OUT)).isEqualTo(RowKind.RIGHTS);
		assertThat(kind("Vencimento", Direction.OUT)).isEqualTo(RowKind.REDEMPTION);
		assertThat(kind("Empréstimo", Direction.IN)).isEqualTo(RowKind.IGNORED);
		assertThat(B3Rows.classify(ImportSource.TRADE, "Compra", Direction.IN, "Opção de Compra").kind()).isEqualTo(RowKind.IGNORED);
	}

	@Test
	void labelsTheRowsTheWayTheScreenShowsThem() {
		assertThat(B3Rows.classify(ImportSource.MOVEMENT, "Juros", Direction.IN, "")).isEqualTo(new Classified(RowKind.INCOME, "Juros"));
		assertThat(B3Rows.classify(ImportSource.MOVEMENT, "Juros Sobre Capital Próprio", Direction.IN, "").label()).isEqualTo("JCP");
		assertThat(B3Rows.classify(ImportSource.MOVEMENT, "Compra", Direction.IN, "").label()).isEqualTo("Compra");
		assertThat(B3Rows.classify(ImportSource.MOVEMENT, "Venda", Direction.OUT, "").label()).isEqualTo("Venda");
		assertThat(B3Rows.classify(ImportSource.MOVEMENT, "Desdobro", Direction.IN, "").label()).isEqualTo("Desdobramento");
		assertThat(B3Rows.classify(ImportSource.MOVEMENT, "Resgate Antecipado", Direction.OUT, "")).isEqualTo(new Classified(RowKind.REDEMPTION, "Resgate"));
		assertThat(B3Rows.classify(ImportSource.MOVEMENT, "Resgate", Direction.OUT, "").kind()).isEqualTo(RowKind.REDEMPTION);
		assertThat(B3Rows.classify(ImportSource.MOVEMENT, "Vencimento", Direction.OUT, "").label()).isEqualTo("Vencimento");
		assertThat(B3Rows.classify(ImportSource.MOVEMENT, "Empréstimo", Direction.IN, "").label()).isEqualTo("Empréstimo");
		assertThat(B3Rows.classify(ImportSource.TRADE, "Compra", Direction.IN, "Mercado Fracionário")).isEqualTo(new Classified(RowKind.BUY, "Compra"));
		assertThat(B3Rows.classify(ImportSource.TRADE, "Venda", Direction.OUT, "Mercado à Vista")).isEqualTo(new Classified(RowKind.SELL, "Venda"));
		assertThat(B3Rows.classify(ImportSource.TRADE, "Compra", Direction.IN, "Termo").label()).isEqualTo("Compra (Termo)");
		assertThat(B3Rows.classify(ImportSource.TRADE, "Compra", Direction.IN, "").label()).isEqualTo("Compra (outro mercado)");
		assertThat(B3Rows.classify(ImportSource.MOVEMENT, "Leilão de Fração", Direction.OUT, "").kind()).isEqualTo(RowKind.IGNORED);
	}

	@Test
	void findsThePaperInTheProductAndDropsTheFOfTheFractionalMarket() {
		assertThat(B3Rows.tickerOf("PETR4 - PETROLEO BRASILEIRO S/A")).isEqualTo("PETR4");
		assertThat(B3Rows.tickerOf("PETR4F")).isEqualTo("PETR4");
		assertThat(B3Rows.tickerOf("HGLG11 - CSHG LOGISTICA FII")).isEqualTo("HGLG11");
		assertThat(B3Rows.tickerOf("petr4 - minusculo")).isEqualTo("PETR4");
		assertThat(B3Rows.tickerOf("Tesouro Selic 2029")).isNull();
		assertThat(B3Rows.tickerOf("CDB - BANCO EXEMPLO")).isNull();
	}

	@Test
	void mapsAProductToAKindTheListFirstThenTheCodeAndTheName() {
		AssetGuess bova = B3Rows.guessAsset("BOVA11 - ISHARES", LIST).orElseThrow();
		assertThat(bova.assetClass()).isEqualTo(AssetClass.ETF);
		assertThat(bova.sure()).isTrue();
		assertThat(bova.name()).isEqualTo("iShares Ibovespa");

		assertThat(B3Rows.guessAsset("AAPL34 - APPLE INC", LIST).orElseThrow()).satisfies(g -> {
			assertThat(g.assetClass()).isEqualTo(AssetClass.BDR);
			assertThat(g.sure()).isTrue();
		});
		assertThat(B3Rows.guessAsset("XPTO11 - XPTO FUNDO DE INVESTIMENTO IMOBILIARIO FII", LIST).orElseThrow()).satisfies(g -> {
			assertThat(g.assetClass()).isEqualTo(AssetClass.FII);
			assertThat(g.sure()).isFalse();
			assertThat(g.note()).isEqualTo("Tipo deduzido pelo código. Confira.");
		});
		assertThat(B3Rows.guessAsset("ABCD11 - ISHARES ALGUM FUNDO DE INDICE", LIST).orElseThrow().assetClass()).isEqualTo(AssetClass.ETF);
		assertThat(B3Rows.guessAsset("UNIT11 - EMPRESA S.A.", LIST).orElseThrow()).satisfies(g -> {
			assertThat(g.assetClass()).isEqualTo(AssetClass.STOCK);
			assertThat(g.sure()).isFalse();
		});
		assertThat(B3Rows.guessAsset("VALE3 - VALE S.A.", LIST).orElseThrow()).satisfies(g -> {
			assertThat(g.assetClass()).isEqualTo(AssetClass.STOCK);
			assertThat(g.sure()).isTrue();
			assertThat(g.name()).isEqualTo("VALE S.A.");
		});
		AssetGuess selic = B3Rows.guessAsset("Tesouro Selic 2029", LIST).orElseThrow();
		assertThat(selic.assetClass()).isEqualTo(AssetClass.FIXED);
		assertThat(selic.product()).isEqualTo(FixedProduct.TREASURY);
		assertThat(selic.terms()).isEqualTo(new FixedTerms(IndexKind.SELIC, 1, null));
		assertThat(selic.note()).isNull();
		assertThat(B3Rows.guessAsset("Tesouro IPCA+ 2035", LIST).orElseThrow().terms().index()).isEqualTo(IndexKind.IPCA);
		AssetGuess cdb = B3Rows.guessAsset("CDB - BANCO EXEMPLO", LIST).orElseThrow();
		assertThat(cdb.product()).isEqualTo(FixedProduct.CDB);
		assertThat(cdb.terms()).isEqualTo(new FixedTerms(IndexKind.CDI, 1, null));
		assertThat(B3Rows.guessAsset("Algo desconhecido", LIST)).isEmpty();
	}

	@Test
	void guessesTheRestOfTheFixedIncomeAndTheNamesOfTheList() {
		AssetGuess prefixed = B3Rows.guessAsset("Tesouro Prefixado 2029", LIST).orElseThrow();
		assertThat(prefixed.terms()).isEqualTo(new FixedTerms(IndexKind.PREFIXED, 0, null));
		assertThat(prefixed.note()).isEqualTo("Informe a taxa e o vencimento em Editar.");
		assertThat(B3Rows.guessAsset("Tesouro IPCA+ 2035", LIST).orElseThrow().note()).isEqualTo("Informe a taxa acima do IPCA e o vencimento em Editar.");
		assertThat(B3Rows.guessAsset("LCI - BANCO EXEMPLO", LIST).orElseThrow().product()).isEqualTo(FixedProduct.LCI);
		assertThat(B3Rows.guessAsset("LCA BANCO", LIST).orElseThrow().product()).isEqualTo(FixedProduct.LCA);
		assertThat(B3Rows.guessAsset("DEB - EMPRESA", LIST).orElseThrow().product()).isEqualTo(FixedProduct.DEBENTURE);
		assertThat(B3Rows.guessAsset("CRI - EMPRESA", LIST).orElseThrow().product()).isEqualTo(FixedProduct.OTHER);
		assertThat(B3Rows.guessAsset("CDB", LIST).orElseThrow().key()).isEqualTo("fixed:cdb");
		assertThat(B3Rows.guessAsset("CDBX", LIST)).isEmpty();
		// A BDR of the list with the code as the name: the file has the real one.
		Map<String, ListedAsset> odd = Map.of("AAPL34", new ListedAsset(AssetClass.BDR, "AAPL34"));
		assertThat(B3Rows.guessAsset("AAPL34 - APPLE INC", odd).orElseThrow().name()).isEqualTo("APPLE INC");
		// A product with a code and no name.
		assertThat(B3Rows.guessAsset("ZZZZ3", Map.of()).orElseThrow().name()).isEqualTo("ZZZZ3");
		assertThat(B3Rows.guessAsset("ZZZZ3 - " + "N".repeat(300), Map.of()).orElseThrow().name()).hasSize(120);
		assertThat(B3Rows.guessAsset("Tesouro " + "x".repeat(300), LIST).orElseThrow().name()).hasSize(120);
	}

	@Test
	void knowsTheSourceOfAStoredKey() {
		assertThat(B3Rows.sourceOfKey("b3m:abc")).contains(ImportSource.MOVEMENT);
		assertThat(B3Rows.sourceOfKey("b3t:abc")).contains(ImportSource.TRADE);
		assertThat(B3Rows.sourceOfKey("csv:abc")).contains(ImportSource.CSV);
		assertThat(B3Rows.sourceOfKey("f:abc")).isEmpty();
		assertThat(B3Rows.sourceOfKey(null)).isEmpty();
		assertThat(B3Rows.normalize("  Transferência   - LIQUIDAÇÃO ")).isEqualTo("transferencia - liquidacao");
	}

	@Test
	void writesNumbersAsJavaScriptDoes() {
		assertThat(B3Rows.number(null)).isEmpty();
		assertThat(B3Rows.number(10.0)).isEqualTo("10");
		assertThat(B3Rows.number(0.5)).isEqualTo("0.5");
		assertThat(B3Rows.number(1234.56)).isEqualTo("1234.56");
		assertThat(B3Rows.number(0.00001)).isEqualTo("0.00001");
		assertThat(B3Rows.number(1.5e-5)).isEqualTo("0.000015");
		assertThat(B3Rows.number(12345678.9)).isEqualTo("12345678.9");
		assertThat(B3Rows.number(1e-7)).isEqualTo("1e-7");
		assertThat(B3Rows.number(0.0)).isEqualTo("0");
		assertThat(B3Rows.number(1.5e-9)).isEqualTo("1.5e-9");
	}

	// ---- keys

	@Test
	void keysAreStableTellEqualRowsApartAndDependOnTheSource() {
		ParsedFile f = movement(credit("15/02/2022", "Dividendo", PETROBRAS, 100.0, 0.5, 50.0), credit("15/02/2022", "Dividendo", PETROBRAS, 100.0, 0.5, 50.0));

		List<String> keys = B3Rows.rowKeys(f.rows());

		assertThat(keys.get(0)).isNotEqualTo(keys.get(1));
		assertThat(B3Rows.rowKeys(f.rows())).isEqualTo(keys);
		assertThat(keys.get(0)).startsWith("b3m:");
		assertThat(keys.get(0).length()).isLessThanOrEqualTo(64);
		RawRow trade = tr("10/01/2022", "Compra", "PETR4", 1, 1);
		assertThat(B3Rows.rowKeys(List.of(trade)).get(0)).startsWith("b3t:");
		// The keys of the web, kept so a file imported there is not imported again here.
		assertThat(B3Rows.rowKeys(List.of(new RawRow(ImportSource.MOVEMENT, 2, br("10/01/2022"), LIQUIDATION, Direction.IN, "PETR4 - PETROBRAS", BROKER, "",
			100.0, 30.0, 300000L))).get(0)).isEqualTo(B3Rows.rowKeys(List.of(new RawRow(ImportSource.MOVEMENT, 9, br("10/01/2022"), "TRANSFERÊNCIA - liquidação",
				Direction.IN, "petr4 - petrobras", BROKER.toLowerCase(), "", 100.0, 30.0, 300000L))).get(0));
	}

	// ---- wire format

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private static JsonNode wire(String json) {
		return JSON.readTree(json);
	}

	private static String row(String date, String extra) {
		return "{\"line\":2,\"date\":\"" + date + "\",\"type\":\"Compra\",\"direction\":\"IN\",\"product\":\"PETR4 - PETROBRAS\",\"institution\":\"X\",\"market\":\"\","
			+ "\"quantity\":1,\"price\":1,\"totalCents\":100" + extra + "}";
	}

	private static String file(String layout, String rows) {
		return "{\"name\":\"a.xlsx\",\"layout\":\"" + layout + "\",\"rows\":[" + rows + "],\"positions\":[],\"skipped\":0}";
	}

	private static void assertRefused(String json, String message) {
		assertThatThrownBy(() -> B3Wire.decode(wire(json), TODAY)).isInstanceOf(ImportFormatException.class).hasMessageContaining(message);
	}

	@Test
	void goesThereAndBack() {
		List<ParsedFile> back = B3Wire.decode(wire("[" + file("MOVEMENT", row("2022-01-10", "")) + "]"), TODAY);

		assertThat(back).hasSize(1);
		assertThat(back.get(0).layout()).isEqualTo(FileLayout.MOVEMENT);
		assertThat(back.get(0).rows()).containsExactly(new RawRow(ImportSource.MOVEMENT, 2, br("10/01/2022"), "Compra", Direction.IN, "PETR4 - PETROBRAS", "X",
			"", 1.0, 1.0, 100L));
		assertThat(B3Wire.decode(wire("[" + file("trade", row("2022-01-10", "")) + "]"), TODAY).get(0).rows().get(0).source()).isEqualTo(ImportSource.TRADE);
	}

	@Test
	void refusesWhatDoesNotHaveTheShapeDatesInTheFutureAndTooManyRows() {
		String ok = row("2022-01-10", "");
		assertRefused("[]", "Escolha pelo menos um arquivo.");
		assertRefused("{}", "Escolha pelo menos um arquivo.");
		assertRefused("[" + String.join(",", java.util.Collections.nCopies(11, file("MOVEMENT", ok))) + "]", "Envie até 10 arquivos por vez.");
		assertRefused("[" + file("x", ok) + "]", "Dados inválidos");
		assertRefused("[" + file("MOVEMENT", ok.replace("\"IN\"", "99")) + "]", "Dados inválidos");
		assertRefused("[" + file("MOVEMENT", ok.replace("\"IN\"", "\"SIDEWAYS\"")) + "]", "Dados inválidos");
		assertRefused("[" + file("MOVEMENT", row("2027-01-10", "")) + "]", "futuro");
		assertRefused("[" + file("MOVEMENT", row("2022-02-30", "")) + "]", "futuro");
		assertRefused("[" + file("MOVEMENT", row("1990-01-10", "")) + "]", "futuro");
		assertRefused("[" + file("MOVEMENT", row("10/01/2022", "")) + "]", "futuro");
		assertRefused("[" + file("MOVEMENT", ok.replace("\"quantity\":1", "\"quantity\":-1")) + "]", "Dados inválidos");
		assertRefused("[" + file("MOVEMENT", ok.replace("\"quantity\":1", "\"quantity\":1e13")) + "]", "Dados inválidos");
		assertRefused("[" + file("MOVEMENT", ok.replace("\"quantity\":1", "\"quantity\":\"1\"")) + "]", "Dados inválidos");
		assertRefused("[" + file("MOVEMENT", ok.replace("\"totalCents\":100", "\"totalCents\":10.5")) + "]", "Arquivo inválido");
		assertRefused("[" + file("MOVEMENT", ok.replace("\"line\":2", "\"line\":0")) + "]", "Dados inválidos");
		assertRefused("[" + file("MOVEMENT", ok.replace("\"line\":2", "\"line\":2.5")) + "]", "Dados inválidos");
		assertRefused("[" + file("MOVEMENT", ok.replace("\"PETR4 - PETROBRAS\"", "\"" + "p".repeat(301) + "\"")) + "]", "Dados inválidos");
		assertRefused("[" + file("MOVEMENT", ok.replace("\"product\":\"PETR4 - PETROBRAS\"", "\"product\":4")) + "]", "Dados inválidos");
		assertRefused("[" + file("MOVEMENT", "1") + "]", "Dados inválidos");
		assertRefused("[1]", "Dados inválidos");
		assertRefused("[{\"name\":\"a\",\"layout\":\"MOVEMENT\",\"rows\":[],\"positions\":[],\"skipped\":-1}]", "Dados inválidos");
		assertRefused("[{\"name\":\"a\",\"layout\":\"MOVEMENT\",\"rows\":[],\"skipped\":0}]", "Dados inválidos");
		assertRefused("[{\"name\":\"" + "n".repeat(301) + "\",\"layout\":\"MOVEMENT\",\"rows\":[],\"positions\":[],\"skipped\":0}]", "Dados inválidos");
		// A single file over the cap is refused with the same message as several files that add up to it.
		String many = String.join(",", java.util.Collections.nCopies(20_001, ok));
		assertRefused("[" + file("MOVEMENT", many) + "]", "São mais de 20.000 linhas. Baixe um período menor.");
	}

	@Test
	void decodesThePositionAndKeepsTheLayoutsApart() {
		String position = "{\"line\":2,\"product\":\"PETR4 - PETROBRAS\",\"institution\":null,\"quantity\":100}";
		List<ParsedFile> files = B3Wire.decode(wire("[{\"name\":\"" + "n".repeat(250) + "\",\"layout\":\"POSITION\",\"rows\":[],\"positions\":[" + position
			+ "],\"skipped\":3}]"), TODAY);

		assertThat(files.get(0).name()).hasSize(200);
		assertThat(files.get(0).skipped()).isEqualTo(3);
		assertThat(files.get(0).positions()).containsExactly(new PositionRow(2, "PETR4 - PETROBRAS", "", 100));
		assertRefused("[{\"name\":\"a\",\"layout\":\"MOVEMENT\",\"rows\":[],\"positions\":[" + position + "],\"skipped\":0}]", "Arquivo inválido");
		assertRefused("[{\"name\":\"a\",\"layout\":\"POSITION\",\"rows\":[" + row("2022-01-10", "") + "],\"positions\":[],\"skipped\":0}]", "Arquivo inválido");
		assertRefused("[{\"name\":\"a\",\"layout\":\"POSITION\",\"rows\":[],\"positions\":[{\"line\":2,\"product\":\"x\",\"quantity\":null}],\"skipped\":0}]",
			"Arquivo inválido");
		assertRefused("[{\"name\":\"a\",\"layout\":\"POSITION\",\"rows\":[],\"positions\":[3],\"skipped\":0}]", "Dados inválidos");
		assertThat(B3Wire.day("2026-12-15")).contains(TODAY);
		assertThat(B3Wire.day(null)).isEmpty();
		assertThat(FileLayout.of("Movement")).contains(FileLayout.MOVEMENT);
		assertThat(FileLayout.of("zip")).isEmpty();
	}

	// ---- plan

	@Test
	void turnsBuysSellsAndProventosIntoMovesWithTheResultOfTheAsset() {
		ImportPlan p = plan(List.of(movement(credit("10/01/2022", LIQUIDATION, PETROBRAS, 100.0, 30.0, 3000.0),
			credit("15/02/2022", "Dividendo", PETROBRAS, 100.0, 0.5, 50.0), credit("15/03/2022", "Juros Sobre Capital Próprio", PETROBRAS, 100.0, 0.2, 20.0),
			debit("10/04/2022", LIQUIDATION, PETROBRAS, 40.0, 35.0, 1400.0))));

		PlannedAsset petr = assetOf(p, "PETR4");
		assertThat(petr.assetClass).isEqualTo(AssetClass.STOCK);
		assertThat(petr.name).isEqualTo("Petrobras");
		assertThat(petr.investmentId).isNull();
		assertThat(petr.moves).extracting(m -> m.kind, m -> m.label, m -> m.quantity, m -> m.amountCents).containsExactly(
			org.assertj.core.groups.Tuple.tuple(PlannedKind.BUY, "Compra", 100.0, 300000L), org.assertj.core.groups.Tuple.tuple(PlannedKind.DIVIDEND, "Dividendo", null, 5000L),
			org.assertj.core.groups.Tuple.tuple(PlannedKind.DIVIDEND, "JCP", null, 2000L), org.assertj.core.groups.Tuple.tuple(PlannedKind.SELL, "Venda", 40.0, 140000L));
		AssetOutcome out = outcomeOf(p, "PETR4");
		assertThat(out.quantity()).isEqualTo(60);
		assertThat(out.costCents()).isEqualTo(180000);
		assertThat(out.averagePrice()).isEqualTo(30);
		assertThat(out.dividendsCents()).isEqualTo(7000);
		assertThat(out.count()).isEqualTo(4);
		assertThat(out.problems()).isEmpty();
		assertThat(p.files()).extracting(f -> f.name(), f -> f.rows()).containsExactly(org.assertj.core.groups.Tuple.tuple("movimentacao.xlsx", 4));
	}

	@Test
	void leavesOutASellWithNothingBoughtBeforeWithASuggestion() {
		ImportPlan p = plan(List.of(movement(debit("10/04/2022", LIQUIDATION, PETROBRAS, 40.0, 35.0, 1400.0), credit("10/05/2022", LIQUIDATION, PETROBRAS, 10.0, 30.0, 300.0))));

		assertThat(p.selected()).hasSize(1);
		assertThat(firstBlocked(assetOf(p, "PETR4"))).startsWith("Venda de 40 PETR4 em 10/04/2022 sem compra anterior no arquivo. Envie a Movimentação");
	}

	@Test
	void tellsHowMuchWasThereWhenASellIsBiggerThanWhatWasBought() {
		ImportPlan p = plan(List.of(movement(credit("10/01/2022", LIQUIDATION, PETROBRAS, 10.0, 30.0, 300.0), debit("10/04/2022", LIQUIDATION, PETROBRAS, 25.5, 35.0, 892.5))));

		assertThat(firstBlocked(assetOf(p, "PETR4"))).startsWith("Venda de 25,5 PETR4 em 10/04/2022 sem compra anterior suficiente (havia 10) no arquivo.");
		assertThat(p.selected()).hasSize(1);
	}

	@Test
	void needsABuyToCreateAnInvestment() {
		ImportPlan p = plan(List.of(movement(credit("15/02/2022", "Rendimento", "HGLG11 - CSHG", 10.0, 1.0, 10.0))));

		assertThat(p.selected()).isEmpty();
		assertThat(firstBlocked(assetOf(p, "HGLG11"))).contains("precisa de uma compra");
	}

	@Test
	void restatesTheQuantitiesBeforeASplitOrBonusKeepingTheCost() {
		ImportPlan p = plan(List.of(movement(credit("10/01/2022", LIQUIDATION, PETROBRAS, 100.0, 30.0, 3000.0), debit("10/02/2022", LIQUIDATION, PETROBRAS, 20.0, 31.0, 620.0),
			credit("01/03/2022", "Desdobro", PETROBRAS, 80.0, null, null), credit("01/04/2022", "Bonificação em Ativos", PETROBRAS, 16.0, null, null),
			debit("10/05/2022", LIQUIDATION, PETROBRAS, 176.0, 20.0, 3520.0))));

		AssetOutcome out = outcomeOf(p, "PETR4");

		assertThat(out.problems()).isEmpty();
		// 100 bought, 20 sold, 80 doubled to 160, 10% bonus to 176, all sold.
		assertThat(out.order()).extracting(AssetOutcome.Step::quantity).containsExactly(220.0, 44.0, 176.0);
		assertThat(out.factors().values()).hasSize(2);
		assertThat(out.factors().values().stream().toList().get(0)).isCloseTo(2, within(1e-12));
		assertThat(out.factors().values().stream().toList().get(1)).isCloseTo(1.1, within(1e-12));
		assertThat(out.order().get(2).closes()).isTrue();
		assertThat(out.quantity()).isZero();
		assertThat(out.averagePrice()).isNull();
		assertThat(out.count()).isEqualTo(3);
	}

	@Test
	void doesNotRestateMovesThatWereAlreadyInPlannu() {
		List<ExistingInvestment> existing = List.of(petr(stored(MoveKind.BUY, "2021-01-10", 10.0, 30000, null)));

		ImportPlan p = plan(List.of(movement(credit("01/03/2022", "Desdobro", PETROBRAS, 10.0, null, null))), existing, Set.of());

		assertThat(assetOf(p, "PETR4").investmentId).isEqualTo(existing.get(0).id());
		assertThat(firstBlocked(assetOf(p, "PETR4"))).contains("Ajuste essa quantidade à mão");
	}

	@Test
	void refusesAdjustsWithNothingBeforeThem() {
		ImportPlan p = plan(List.of(movement(credit("10/01/2022", LIQUIDATION, PETROBRAS, 100.0, 30.0, 3000.0), credit("01/03/2021", "Desdobro", PETROBRAS, 80.0, null, null),
			debit("01/04/2022", "Grupamento", PETROBRAS, 100.0, null, null))));

		assertThat(assetOf(p, "PETR4").blocked.values()).containsExactlyInAnyOrder("Não havia PETR4 antes de 01/03/2021 para ajustar.",
			"Não havia PETR4 antes de 01/04/2022 para ajustar.");
		assertThat(p.selected()).hasSize(1);
	}

	@Test
	void refusesTradesBeforeASellAlreadyInPlannu() {
		List<ExistingInvestment> existing = List.of(petr(stored(MoveKind.BUY, "2021-01-10", 10.0, 30000, null), stored(MoveKind.SELL, "2023-01-10", 5.0, 20000, null)));

		ImportPlan p = plan(List.of(movement(credit("10/01/2022", LIQUIDATION, PETROBRAS, 100.0, 30.0, 3000.0), credit("10/01/2024", LIQUIDATION, PETROBRAS, 1.0, 30.0, 30.0))),
			existing, Set.of());

		assertThat(p.selected()).hasSize(1);
		assertThat(firstBlocked(assetOf(p, "PETR4"))).contains("Já existe uma venda de PETR4 em 10/01/2023");
	}

	@Test
	void treatsTesouroAsRendaFixaWithTheVencimentoTakingEverything() {
		ImportPlan p = plan(List.of(movement(credit("10/01/2022", "Compra", "Tesouro Selic 2025", 1.5, 11000.0, 16500.0),
			debit("01/03/2025", "Vencimento", "Tesouro Selic 2025", 1.5, 14000.0, 21000.0))));

		AssetOutcome out = outcomeOf(p, "fixed:tesouro selic 2025");

		assertThat(out.problems()).isEmpty();
		assertThat(out.order()).extracting(AssetOutcome.Step::quantity, AssetOutcome.Step::closes).containsExactly(org.assertj.core.groups.Tuple.tuple(null, false),
			org.assertj.core.groups.Tuple.tuple(null, true));
		assertThat(assetOf(p, "fixed:tesouro selic 2025").assetClass).isEqualTo(AssetClass.FIXED);
	}

	@Test
	void handlesRedemptionsOfRendaFixaThatAreNotTheWholePosition() {
		ImportPlan partial = plan(List.of(movement(credit("10/01/2022", "Compra", "CDB - BANCO EXEMPLO", null, null, 1000.0),
			debit("10/02/2022", "Resgate", "CDB - BANCO EXEMPLO", null, null, 400.0))));
		AssetOutcome out = outcomeOf(partial, "fixed:cdb - banco exemplo");
		assertThat(out.problems()).isEmpty();
		assertThat(out.costCents()).isEqualTo(60000);
		assertThat(out.order()).extracting(AssetOutcome.Step::closes).containsExactly(false, false);

		ImportPlan byQuantity = plan(List.of(movement(credit("10/01/2022", "Compra", "Tesouro Selic 2025", 2.0, 5000.0, 10000.0),
			debit("10/02/2022", "Resgate", "Tesouro Selic 2025", 0.5, 5100.0, 2550.0))));
		assertThat(outcomeOf(byQuantity, "fixed:tesouro selic 2025").costCents()).isEqualTo(750000);

		ImportPlan whole = plan(List.of(movement(credit("10/01/2022", "Compra", "CDB - BANCO EXEMPLO", null, null, 1000.0),
			debit("10/02/2022", "Resgate Antecipado", "CDB - BANCO EXEMPLO", null, null, 1200.0))));
		assertThat(outcomeOf(whole, "fixed:cdb - banco exemplo").order().get(1).closes()).isTrue();

		ImportPlan without = plan(List.of(movement(debit("10/02/2022", "Resgate", "CDB - BANCO EXEMPLO", null, null, 400.0),
			credit("10/03/2022", "Compra", "CDB - BANCO EXEMPLO", null, null, 100.0))));
		assertThat(firstBlocked(assetOf(without, "fixed:cdb - banco exemplo"))).startsWith("Resgate de CDB - BANCO EXEMPLO em 10/02/2022 sem aplicação anterior no arquivo.");
	}

	@Test
	void pairsTransfersBetweenInstitutionsAndWarnsAboutOneSideAlone() {
		ImportPlan p = plan(List.of(movement(credit("10/01/2022", LIQUIDATION, PETROBRAS, 100.0, 30.0, 3000.0), debit("10/06/2022", "Transferência", PETROBRAS, 100.0, null, null),
			mv(Direction.IN, "11/06/2022", "Transferência", PETROBRAS, 100.0, null, null, "OUTRA CORRETORA S/A"),
			credit("11/06/2022", "Transferência", "BOVA11 - ISHARES", 5.0, null, null), debit("12/06/2022", "Transferência", "HGLG11 - CSHG", 2.0, null, null))));

		assertThat(assetOf(p, "PETR4").notes).allMatch(n -> !n.warn());
		assertThat(assetOf(p, "PETR4").notes.get(0).text()).isEqualTo("Transferência entre instituições: a quantidade e o custo continuam os mesmos.");
		assertThat(assetOf(p, "BOVA11").notes.get(0).warn()).isTrue();
		assertThat(assetOf(p, "BOVA11").notes.get(0).text()).startsWith("Chegaram 5 BOVA11 de outra instituição em 11/06/2022");
		assertThat(assetOf(p, "HGLG11").notes.get(0).text()).startsWith("Saíram 2 HGLG11 para outra instituição em 12/06/2022");
		assertThat(p.warnings()).anyMatch(w -> w.contains("mais de uma instituição"));
		assertThat(p.warnings()).anyMatch(w -> w.contains("CORRETORA EXEMPLO S/A, OUTRA CORRETORA S/A"));
	}

	@Test
	void notesRightsUpdatesOptionsAndUnknownProductsWithoutMoves() {
		ImportPlan p = plan(List.of(movement(credit("10/01/2022", "Direito de Subscrição", "PETR12 - PETROBRAS DIREITO", 3.0, null, null),
			credit("10/01/2022", "Atualização", PETROBRAS, 3.0, null, null), credit("10/01/2022", "Compra", "Coisa estranha", 3.0, 1.0, 3.0)),
			trades(tr("10/01/2022", "Compra", "PETRA100", 100, 0.5, "Opção de Compra"))));

		assertThat(p.selected()).isEmpty();
		assertThat(p.others()).extracting(n -> n.text(), n -> n.warn()).containsExactly(
			org.assertj.core.groups.Tuple.tuple("PETR12 - PETROBRAS DIREITO: Direitos de subscrição não entram na carteira. Se você subscreveu, as novas cotas aparecem em outra linha.",
				false),
			org.assertj.core.groups.Tuple.tuple("Produto não reconhecido: Coisa estranha.", true),
			org.assertj.core.groups.Tuple.tuple("PETRA100: opções, termo e futuro não entram na carteira.", false));
		assertThat(p.assets()).extracting(a -> a.key).containsExactly("PETR4");
		assertThat(assetOf(p, "PETR4").notes.get(0).text()).contains("Atualização não importada");
	}

	@Test
	void notesWhatCannotBecomeAMove() {
		ImportPlan p = plan(List.of(movement(credit("10/01/2022", LIQUIDATION, PETROBRAS, 10.0, 30.0, 300.0), credit("11/01/2022", LIQUIDATION, PETROBRAS, 5.0, null, null),
			credit("12/01/2022", "Compra", PETROBRAS, 5.0, null, null), credit("13/01/2022", "Compra", PETROBRAS, null, 2.0, 10.0),
			credit("14/01/2022", "Dividendo", PETROBRAS, 10.0, null, null), credit("15/01/2022", "Empréstimo", PETROBRAS, 10.0, null, null),
			credit("16/01/2022", "Bonificação em Ativos", "HGLG11 - CSHG", null, null, null)),
			trades(tr("10/01/2022", "Compra", "PETR4", 1, 1, "Opção de Compra"))));

		assertThat(assetOf(p, "PETR4").notes).extracting(n -> n.text(), n -> n.warn()).containsExactly(
			org.assertj.core.groups.Tuple.tuple("Linha sem valor. Envie também o arquivo de Negociação, que tem o preço.", true),
			org.assertj.core.groups.Tuple.tuple("Linha sem valor.", true), org.assertj.core.groups.Tuple.tuple("Linha sem quantidade.", true),
			org.assertj.core.groups.Tuple.tuple("Provento sem valor.", true), org.assertj.core.groups.Tuple.tuple("Tipo de movimentação não importado.", true),
			org.assertj.core.groups.Tuple.tuple("Opções, termo e futuro não entram na carteira.", false));
		assertThat(assetOf(p, "HGLG11").notes.get(0).text()).isEqualTo("Ajuste de quantidade não importado.");
		assertThat(B3Plan.assetWarnings(assetOf(p, "PETR4"))).contains("Linha sem valor.", "Provento sem valor.").doesNotContain("Opções, termo e futuro não entram na carteira.");
		// An adjust on renda fixa is not a quantity either.
		ImportPlan fixed = plan(List.of(movement(credit("10/01/2022", "Desdobro", "CDB - BANCO", 2.0, null, null))));
		assertThat(assetOf(fixed, "fixed:cdb - banco").notes.get(0).text()).isEqualTo("Ajuste de quantidade não importado.");
	}

	@Test
	void checksTheResultAgainstThePosicao() {
		ImportPlan p = plan(List.of(movement(credit("10/01/2022", LIQUIDATION, PETROBRAS, 100.0, 30.0, 3000.0)), position(PETROBRAS, 100)));

		assertThat(assetOf(p, "PETR4").b3Quantity).isEqualTo(100);
		ImportPlan two = plan(List.of(movement(credit("10/01/2022", LIQUIDATION, PETROBRAS, 100.0, 30.0, 3000.0)), position(PETROBRAS, 60), position("PETR4F", 40.5),
			position("Coisa estranha", 1)));
		assertThat(assetOf(two, "PETR4").b3Quantity).isEqualTo(100.5);
		assertThat(B3Plan.brDate(LocalDate.parse("2022-01-10"))).isEqualTo("10/01/2022");
	}

	@Test
	void saysThePosicaoAloneOnlyChecks() {
		ImportPlan p = plan(List.of(position(PETROBRAS, 100)));

		assertThat(p.assets()).isEmpty();
		assertThat(p.warnings()).containsExactly("A Posição serve só para conferir. Envie também a Movimentação para importar.");
	}

	@Test
	void listsTheAssetsWithMovesFirstThenTheOnesWithOnlyNotesSortedByCode() {
		ImportPlan p = plan(List.of(movement(credit("11/06/2022", "Transferência", "BOVA11 - ISHARES", 5.0, null, null),
			credit("10/01/2022", LIQUIDATION, "VALE3 - VALE", 10.0, 1.0, 10.0), credit("10/01/2022", LIQUIDATION, PETROBRAS, 10.0, 1.0, 10.0),
			credit("10/01/2022", "Atualização", "HGLG11 - CSHG", 1.0, null, null))));

		assertThat(p.assets()).extracting(a -> a.key).containsExactly("PETR4", "VALE3", "BOVA11", "HGLG11");
	}

	@Test
	void keepsWhatIsAlreadyInPlannuAsTheBaseOfTheResult() {
		List<ExistingInvestment> existing = List.of(
			new ExistingInvestment(UUID.randomUUID(), AssetClass.FIXED, null, "CDB Antigo", List.of(stored(MoveKind.BUY, "2021-01-10", null, 100000, null))),
			petr(stored(MoveKind.BUY, "2021-01-10", 10.0, 30000, null), stored(MoveKind.DIVIDEND, "2021-02-10", null, 500, null)));

		ImportPlan p = plan(List.of(movement(debit("10/04/2022", LIQUIDATION, PETROBRAS, 4.0, 35.0, 140.0), credit("10/04/2022", "Compra", "CDB ANTIGO", null, null, 500.0))),
			existing, Set.of());

		AssetOutcome out = outcomeOf(p, "PETR4");
		assertThat(out.problems()).isEmpty();
		assertThat(out.quantity()).isEqualTo(6);
		assertThat(out.costCents()).isEqualTo(18000);
		assertThat(assetOf(p, "fixed:cdb antigo").investmentId).isEqualTo(existing.get(0).id());
		assertThat(assetOf(p, "fixed:cdb antigo").name).isEqualTo("CDB Antigo");
		assertThat(outcomeOf(p, "fixed:cdb antigo").costCents()).isEqualTo(150000);
		// A sell of everything that was stored, then a sell of more: one share left, then none.
		ExistingInvestment sold = petr(stored(MoveKind.BUY, "2021-01-10", 10.0, 30000, null), stored(MoveKind.SELL, "2021-06-10", 4.0, 14000, null),
			stored(MoveKind.SELL, "2021-07-10", null, 14000, null));
		AssetOutcome after = B3Plan.assetOutcome(assetOf(plan(List.of(movement(credit("10/01/2022", LIQUIDATION, PETROBRAS, 1.0, 30.0, 30.0))), List.of(sold), Set.of()), "PETR4"),
			Set.of());
		assertThat(after.quantity()).isZero();
	}

	// ---- dedupe

	private static RawRow liquidation(String date, double quantity, double total) {
		return credit(date, LIQUIDATION, PETROBRAS, quantity, total / quantity, total);
	}

	private static RawRow liquidationOut(String date, double quantity, double total) {
		return debit(date, LIQUIDATION, PETROBRAS, quantity, total / quantity, total);
	}

	@Test
	void letsTheNegociacaoReplaceTheLiquidacoesItCoversAddingTheFractionalTrades() {
		ImportPlan p = plan(List.of(movement(liquidation("12/01/2022", 107, 3210), liquidation("20/05/2022", 50, 1500)),
			trades(tr("10/01/2022", "Compra", "PETR4", 100, 30), tr("10/01/2022", "Compra", "PETR4F", 7, 30))));

		PlannedAsset petr = assetOf(p, "PETR4");

		assertThat(petr.moves).extracting(m -> m.source, m -> m.date, m -> m.quantity).containsExactly(
			org.assertj.core.groups.Tuple.tuple(ImportSource.TRADE, LocalDate.parse("2022-01-10"), 100.0),
			org.assertj.core.groups.Tuple.tuple(ImportSource.TRADE, LocalDate.parse("2022-01-10"), 7.0),
			org.assertj.core.groups.Tuple.tuple(ImportSource.MOVEMENT, LocalDate.parse("2022-05-20"), 50.0));
		assertThat(p.warnings()).anyMatch(w -> w.startsWith("1 liquidação"));
		assertThat(outcomeOf(p, "PETR4").quantity()).isEqualTo(157);
	}

	@Test
	void countsSeveralLiquidacoesReplacedAndSeveralRepeatedRows() {
		ImportPlan p = plan(List.of(movement(liquidation("12/01/2022", 100, 3000), liquidation("13/01/2022", 50, 1500), liquidationOut("14/01/2022", 20, 600)),
			movement(liquidation("12/01/2022", 100, 3000), liquidationOut("14/01/2022", 20, 600)),
			trades(tr("10/01/2022", "Compra", "PETR4", 100, 30), tr("11/01/2022", "Compra", "PETR4", 50, 30), tr("12/01/2022", "Venda", "PETR4", 20, 30))));

		assertThat(p.warnings()).anyMatch(w -> w.startsWith("3 liquidações da Movimentação foram trocadas"));
		assertThat(p.warnings()).anyMatch(w -> w.startsWith("2 linhas aparecem em mais de um arquivo e entram uma vez só."));
		assertThat(assetOf(p, "PETR4").moves).allMatch(m -> m.source == ImportSource.TRADE);
	}

	@Test
	void doesNotMatchALiquidacaoOfAnotherSideQuantityOrTooFarFromTheTrade() {
		ImportPlan p = plan(List.of(movement(liquidation("25/01/2022", 100, 3000), liquidation("12/01/2022", 99, 2970)), trades(tr("10/01/2022", "Compra", "PETR4", 100, 30))));

		assertThat(assetOf(p, "PETR4").moves).hasSize(3);
		// Another side and another institution do not match either.
		ImportPlan side = plan(List.of(movement(liquidationOut("12/01/2022", 100, 3000), mv(Direction.IN, "12/01/2022", LIQUIDATION, PETROBRAS, 100.0, 30.0, 3000.0, "OUTRA S/A")),
			trades(tr("10/01/2022", "Compra", "PETR4", 100, 30))));
		assertThat(assetOf(side, "PETR4").moves).hasSize(3);
	}

	@Test
	void countsARowPresentInTwoFilesOnce() {
		RawRow row = liquidation("12/01/2022", 100, 3000);

		ImportPlan p = plan(List.of(movement(row), movement(row)));

		assertThat(assetOf(p, "PETR4").moves).hasSize(1);
		assertThat(p.warnings()).anyMatch(w -> w.startsWith("1 linha aparece em mais de um arquivo e entra uma vez só."));
	}

	@Test
	void flagsRowsAlreadyImportedEqualToAStoredMoveOrATradeAlreadyStoredAsALiquidacao() {
		ParsedFile f = movement(liquidation("12/01/2022", 100, 3000), credit("15/02/2022", "Dividendo", PETROBRAS, 100.0, 0.5, 50.0));
		String buyKey = B3Rows.rowKeys(f.rows()).get(0);
		List<ExistingInvestment> existing = List.of(petr(stored(MoveKind.BUY, "2022-01-12", 100.0, 300000, buyKey), stored(MoveKind.DIVIDEND, "2022-02-15", null, 5000, null)));

		ImportPlan p = plan(List.of(f), existing, Set.of(buyKey));

		assertThat(assetOf(p, "PETR4").moves).extracting(m -> m.duplicate).containsExactly("Já importado antes.", "Igual a um movimento que já está no Plannu.");
		assertThat(p.selected()).isEmpty();

		ImportPlan later = plan(List.of(trades(tr("10/01/2022", "Compra", "PETR4", 60, 30), tr("10/01/2022", "Compra", "PETR4F", 40, 30))), existing, Set.of());
		assertThat(assetOf(later, "PETR4").moves).extracting(m -> m.duplicate).containsExactly("Já importado pela Movimentação.", "Já importado pela Movimentação.");
	}

	@Test
	void flagsALiquidacaoAlreadyStoredThroughTheNegociacao() {
		ParsedFile t = trades(tr("10/01/2022", "Compra", "PETR4", 100, 30));
		String key = B3Rows.rowKeys(t.rows()).get(0);
		List<ExistingInvestment> existing = List.of(petr(stored(MoveKind.BUY, "2022-01-10", 100.0, 300000, key)));

		ImportPlan p = plan(List.of(movement(liquidation("12/01/2022", 100, 3000))), existing, Set.of());

		assertThat(assetOf(p, "PETR4").moves.get(0).duplicate).isEqualTo("Já importado pela Negociação.");
		// Too far away from the stored trade: it is a new move.
		ImportPlan far = plan(List.of(movement(liquidation("20/01/2022", 100, 3000))), existing, Set.of());
		assertThat(assetOf(far, "PETR4").moves.get(0).duplicate).isNull();
	}

	@Test
	void takesASplitAsAlreadyConsideredWhenTheTradesBeforeItWereImported() {
		ParsedFile f = movement(liquidation("12/01/2022", 100, 3000), credit("01/03/2022", "Desdobro", PETROBRAS, 100.0, null, null));
		String buyKey = B3Rows.rowKeys(f.rows()).get(0);
		List<ExistingInvestment> existing = List.of(petr(stored(MoveKind.BUY, "2022-01-12", 200.0, 300000, buyKey)));

		ImportPlan p = plan(List.of(f), existing, Set.of(buyKey));

		assertThat(assetOf(p, "PETR4").moves).extracting(m -> m.duplicate).containsExactly("Já importado antes.", "Já considerado na importação anterior.");
		assertThat(p.selected()).isEmpty();
	}

	@Test
	void keepsTheOrderOfMovesOfTheSameDayBuysAdjustsSellsThenProventos() {
		ImportPlan p = plan(List.of(movement(debit("10/01/2022", LIQUIDATION, PETROBRAS, 5.0, 1.0, 5.0), credit("10/01/2022", "Dividendo", PETROBRAS, 1.0, 1.0, 1.0),
			credit("10/01/2022", LIQUIDATION, PETROBRAS, 10.0, 1.0, 10.0))));

		assertThat(assetOf(p, "PETR4").moves).extracting(m -> m.kind).containsExactly(PlannedKind.BUY, PlannedKind.SELL, PlannedKind.DIVIDEND);
		PlannedMove sell = assetOf(p, "PETR4").moves.get(1);
		assertThat(sell.quantity).isEqualTo(5);
	}

}
