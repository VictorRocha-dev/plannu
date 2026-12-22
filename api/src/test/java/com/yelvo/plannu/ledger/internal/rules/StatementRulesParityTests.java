package com.yelvo.plannu.ledger.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.yelvo.plannu.ledger.internal.rules.StatementCsv.AmountMode;
import com.yelvo.plannu.ledger.internal.rules.StatementCsv.Delimiter;
import com.yelvo.plannu.ledger.internal.rules.StatementMatch.Categorized;
import com.yelvo.plannu.ledger.internal.rules.StatementMatch.Existing;
import com.yelvo.plannu.ledger.internal.rules.StatementText.DateFormat;
import com.yelvo.plannu.ledger.internal.rules.StatementText.Decimal;
import com.yelvo.plannu.ledger.internal.rules.StatementText.Encoding;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Port of web/test/statement-parsers.test.ts: the cases of the old Vitest file over the same synthetic fixtures. The guess
 * of the columns (guessMapping) stays in the browser, which shows the columns to the person; here the mappings are given.
 */
class StatementRulesParityTests {

	private static byte[] utf8(String text) {
		return text.getBytes(StandardCharsets.UTF_8);
	}

	/** Latin-1 bytes of a string (only for characters below 256). */
	private static byte[] latin1(String text) {
		return text.getBytes(StandardCharsets.ISO_8859_1);
	}

	private static final String SGML_HEADER = "OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nSECURITY:NONE\r\nENCODING:USASCII\r\nCHARSET:1252\r\n"
		+ "COMPRESSION:NONE\r\nOLDFILEUID:NONE\r\nNEWFILEUID:NONE\r\n\r\n";

	private static String bankSgml(String trns) {
		return SGML_HEADER + "<OFX>\n"
			+ "<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>20261130120000[-3:BRT]<LANGUAGE>POR</SONRS></SIGNONMSGSRSV1>\n"
			+ "<BANKMSGSRSV1><STMTTRNRS><TRNUID>1<STMTRS><CURDEF>BRL\n"
			+ "<BANKACCTFROM><BANKID>0000<ACCTID>12345-6<ACCTTYPE>CHECKING</BANKACCTFROM>\n"
			+ "<BANKTRANLIST><DTSTART>20261101<DTEND>20261130\n" + trns + "\n</BANKTRANLIST>\n"
			+ "<LEDGERBAL><BALAMT>100.00<DTASOF>20261130</LEDGERBAL>\n</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>";
	}

	private static Long cents(String text) {
		return StatementText.parseAmountCents(text, Decimal.AUTO);
	}

	// ---- statement text

	@Test
	void readsAmountsWithACommaOrADotDecimalSignsAndSuffixes() {
		assertThat(cents("1.234,56")).isEqualTo(123456);
		assertThat(cents("-12.50")).isEqualTo(-1250);
		assertThat(cents("-123,4")).isEqualTo(-12340);
		assertThat(cents("R$ -1.234,56")).isEqualTo(-123456);
		assertThat(cents("(12,50)")).isEqualTo(-1250);
		assertThat(cents("12,50-")).isEqualTo(-1250);
		assertThat(cents("12,50 D")).isEqualTo(-1250);
		assertThat(cents("12,50 C")).isEqualTo(1250);
		assertThat(cents("1,234.56")).isEqualTo(123456);
		assertThat(cents("1.234.567")).isEqualTo(123456700);
		assertThat(cents("+50")).isEqualTo(5000);
		assertThat(cents("10.005")).isEqualTo(1001);
		assertThat(StatementText.parseAmountCents("1.234", Decimal.COMMA)).isEqualTo(123400);
		assertThat(StatementText.parseAmountCents("1.234", Decimal.DOT)).isEqualTo(123);
		assertThat(cents("abc")).isNull();
		assertThat(cents("")).isNull();
		// More than one of the last separator is grouping, as in the web.
		assertThat(cents("1,2,3")).isEqualTo(12300);
		assertThat(cents("-")).isNull();
	}

	@Test
	void readsPtBrAndIsoDatesAndRefusesImpossibleOnes() {
		assertThat(StatementText.parseDateText("05/11/2026", DateFormat.DMY)).contains(LocalDate.of(2026, 11, 5));
		assertThat(StatementText.parseDateText("5/1/26", DateFormat.DMY)).contains(LocalDate.of(2026, 1, 5));
		assertThat(StatementText.parseDateText("2026-11-05", DateFormat.YMD)).contains(LocalDate.of(2026, 11, 5));
		assertThat(StatementText.parseDateText("2026-11-05T10:20:00", DateFormat.YMD)).contains(LocalDate.of(2026, 11, 5));
		assertThat(StatementText.parseDateText("20261105", DateFormat.YMD)).contains(LocalDate.of(2026, 11, 5));
		assertThat(StatementText.parseDateText("31/02/2026", DateFormat.DMY)).isEmpty();
		assertThat(StatementText.parseDateText("2026-11-05", DateFormat.DMY)).isEmpty();
		assertThat(StatementText.parseDateText("05/11/1980", DateFormat.DMY)).isEmpty();
		assertThat(StatementText.guessDateFormat(List.of("05/11/2026", ""))).isEqualTo(DateFormat.DMY);
		assertThat(StatementText.guessDateFormat(List.of("2026-11-05"))).isEqualTo(DateFormat.YMD);
		assertThat(StatementText.guessDateFormat(List.of("x"))).isNull();
		assertThat(StatementText.guessDateFormat(List.of())).isNull();
	}

	@Test
	void findsInstallmentsAndCardPayments() {
		assertThat(StatementText.installmentOf("LOJA EXEMPLO PARC 02/10")).isEqualTo(new StatementText.Installment(2, 10));
		assertThat(StatementText.installmentOf("Compra - Parcela 3/12")).isEqualTo(new StatementText.Installment(3, 12));
		assertThat(StatementText.installmentOf("LOJA EXEMPLO 01/03")).isEqualTo(new StatementText.Installment(1, 3));
		assertThat(StatementText.installmentOf("Mercado Central")).isNull();
		assertThat(StatementText.installmentOf("LOJA 05/03")).isNull();
		assertThat(StatementText.isCardPayment("PAGAMENTO RECEBIDO", 50000)).isTrue();
		assertThat(StatementText.isCardPayment("Pagamento em 05 NOV", 50000)).isTrue();
		assertThat(StatementText.isCardPayment("Pagamento", 50000)).isTrue();
		assertThat(StatementText.isCardPayment("PAGAMENTO DE FATURA", 50000)).isTrue();
		assertThat(StatementText.isCardPayment("PAGAMENTO RECEBIDO", -50000)).isFalse();
		assertThat(StatementText.isCardPayment("ESTORNO LOJA", 1000)).isFalse();
	}

	@Test
	void comparesDescriptionsByTheirMeaningfulWords() {
		assertThat(StatementText.similarDescriptions("PIX ENVIADO Fulano de Tal", "Fulano")).isTrue();
		assertThat(StatementText.similarDescriptions("COMPRA CARTAO PADARIA SOL", "Padaria Sol")).isTrue();
		assertThat(StatementText.similarDescriptions("PADARIA SOL", "POSTO LUA")).isFalse();
		assertThat(StatementText.similarDescriptions("PIX", "Padaria")).isFalse();
		assertThat(StatementText.similarDescriptions("Loja Alfa Beta", "Loja Alfa Gama")).isTrue();
		assertThat(StatementText.descriptionKey("COMPRA CARTAO PADARIA SOL 0123")).isEqualTo("padaria sol");
		assertThat(StatementText.cleanDescription("  a   b  ")).isEqualTo("a b");
		assertThat(StatementText.cleanDescription("x".repeat(200))).hasSize(120);
	}

	@Test
	void decodesUtf8AndWindows1252TrustingTheBytesOverAWrongDeclaration() {
		assertThat(StatementText.decodeBytes(latin1("Padaria São João"), Encoding.WINDOWS_1252).text()).isEqualTo("Padaria São João");
		StatementText.Decoded utf = StatementText.decodeBytes(utf8("Padaria São João"), Encoding.WINDOWS_1252);
		assertThat(utf.text()).isEqualTo("Padaria São João");
		assertThat(utf.encoding()).isEqualTo(Encoding.UTF_8);
		StatementText.Decoded wrong = StatementText.decodeBytes(latin1("Padaria São João"), Encoding.UTF_8);
		assertThat(wrong.text()).isEqualTo("Padaria São João");
		assertThat(wrong.encoding()).isEqualTo(Encoding.WINDOWS_1252);
		byte[] bom = new byte[] {(byte) 0xef, (byte) 0xbb, (byte) 0xbf, 'A', (byte) 0xc3, (byte) 0xa7};
		assertThat(StatementText.decodeBytes(bom, null).text()).isEqualTo("Aç");
		byte[] utf16 = "Ação".getBytes(StandardCharsets.UTF_16LE);
		byte[] withBom = new byte[utf16.length + 2];
		withBom[0] = (byte) 0xff;
		withBom[1] = (byte) 0xfe;
		System.arraycopy(utf16, 0, withBom, 2, utf16.length);
		assertThat(StatementText.decodeBytes(withBom, null).text()).isEqualTo("Ação");
		assertThat(StatementText.encodingFromName("UTF-8")).isEqualTo(Encoding.UTF_8);
		assertThat(StatementText.encodingFromName("cp1252")).isEqualTo(Encoding.WINDOWS_1252);
		assertThat(StatementText.encodingFromName("NONE")).isNull();
		assertThat(StatementText.encodingFromName("klingon")).isNull();
		assertThat(StatementText.encodingFromName(null)).isNull();
	}

	// ---- OFX

	@Test
	void readsAnOfx1BankStatementInWindows1252WithUnclosedTags() {
		String file = bankSgml("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103120000[-3:BRT]<TRNAMT>-45,90<FITID>A1<MEMO>PADARIA SÃO JOÃO</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261105<TRNAMT>2500.00<FITID>A2<NAME>SALARIO EMPRESA FICTICIA</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>OTHER<DTPOSTED>20261101<TRNAMT>0.00<FITID>A0<MEMO>SALDO ANTERIOR</STMTTRN>");

		assertThat(OfxParser.declaredEncoding(SGML_HEADER)).isEqualTo(Encoding.WINDOWS_1252);
		OfxParser.Statement ofx = OfxParser.parse(latin1(file));

		assertThat(ofx.kind()).isEqualTo(OfxParser.Kind.BANK);
		assertThat(ofx.encoding()).isEqualTo(Encoding.WINDOWS_1252);
		assertThat(ofx.currency()).isEqualTo("BRL");
		assertThat(ofx.start()).isEqualTo(LocalDate.of(2026, 11, 1));
		assertThat(ofx.end()).isEqualTo(LocalDate.of(2026, 11, 30));
		assertThat(ofx.skipped()).isEqualTo(1);
		assertThat(ofx.lines()).extracting(Statements.Line::date, Statements.Line::amountCents, Statements.Line::description, Statements.Line::fitid)
			.containsExactly(org.assertj.core.groups.Tuple.tuple(LocalDate.of(2026, 11, 3), -4590L, "PADARIA SÃO JOÃO", "A1"),
				org.assertj.core.groups.Tuple.tuple(LocalDate.of(2026, 11, 5), 250000L, "SALARIO EMPRESA FICTICIA", "A2"));
	}

	@Test
	void readsAnOfx1FileWhoseTransactionsAreNotClosedAtAll() {
		String file = bankSgml("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-10.00<FITID>B1<MEMO>CAFE UM\n"
			+ "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261104<TRNAMT>-20.00<FITID>B2<MEMO>CAFE DOIS");

		OfxParser.Statement ofx = OfxParser.parse(utf8(file));

		assertThat(ofx.lines()).extracting(Statements.Line::description, Statements.Line::amountCents)
			.containsExactly(org.assertj.core.groups.Tuple.tuple("CAFE UM", -1000L), org.assertj.core.groups.Tuple.tuple("CAFE DOIS", -2000L));
	}

	@Test
	void readsAnOfx2XmlCreditCardStatementInUtf8WithEntities() {
		String file = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"no\"?>\n"
			+ "<?OFX OFXHEADER=\"200\" VERSION=\"211\" SECURITY=\"NONE\" OLDFILEUID=\"NONE\" NEWFILEUID=\"NONE\"?>\n"
			+ "<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><CURDEF>BRL</CURDEF>\n"
			+ "<BANKTRANLIST><DTSTART>20261010000000[-3:BRT]</DTSTART><DTEND>20261109000000[-3:BRT]</DTEND>\n"
			+ "<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261012000000[-3:BRT]</DTPOSTED><TRNAMT>-89.90</TRNAMT><FITID>uuid-1</FITID><MEMO>Café &amp; Cia &#233; &#xE9; &bogus; &#0;</MEMO></STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260815000000[-3:BRT]</DTPOSTED><TRNAMT>-120.00</TRNAMT><FITID>uuid-2</FITID><MEMO>Loja Exemplo - Parcela 3/10</MEMO></STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261020000000[-3:BRT]</DTPOSTED><TRNAMT>1500.00</TRNAMT><FITID>uuid-3</FITID><MEMO>Pagamento recebido</MEMO></STMTTRN>\n"
			+ "</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>";

		OfxParser.Statement ofx = OfxParser.parse(utf8(file));

		assertThat(ofx.kind()).isEqualTo(OfxParser.Kind.CARD);
		assertThat(ofx.encoding()).isEqualTo(Encoding.UTF_8);
		assertThat(ofx.lines()).extracting(Statements.Line::description)
			.containsExactly("Café & Cia é é &bogus; &#0;", "Loja Exemplo - Parcela 3/10", "Pagamento recebido");
		List<Statements.Row> rows = Statements.keyLines(ofx.lines(), true);
		assertThat(rows.get(1).installment()).isEqualTo(new StatementText.Installment(3, 10));
		assertThat(rows).extracting(Statements.Row::cardPayment).containsExactly(false, false, true);
	}

	@Test
	void signsAmountsByTrntypeWhenTheBankWritesThemAllPositive() {
		String file = bankSgml("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>45.90<FITID>C1<MEMO>MERCADO</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261104<TRNAMT>100.00<FITID>C2<MEMO>PIX RECEBIDO</STMTTRN>");

		assertThat(OfxParser.parse(utf8(file)).lines()).extracting(Statements.Line::amountCents).containsExactly(-4590L, 10000L);
	}

	@Test
	void describesWithNameAndMemoOrTheChecknumber() {
		String file = bankSgml("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-1.00<FITID>D1<NAME>LOJA<MEMO>COMPRA LOJA CENTRO</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-2.00<FITID>D2<NAME>LOJA CENTRO<MEMO>LOJA</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-3.00<FITID>D3<NAME>FULANO<MEMO>PIX</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>CHECK<DTPOSTED>20261103<TRNAMT>-4.00<FITID>D4<CHECKNUM>123</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>FEE<DTPOSTED>20261103<TRNAMT>-5.00<FITID>D5</STMTTRN>\n"
			+ "<STMTTRN><TRNTYPE>FEE<TRNAMT>-5.00<FITID>D6<MEMO>SEM DATA</STMTTRN>");

		OfxParser.Statement ofx = OfxParser.parse(utf8(file));

		assertThat(ofx.lines()).extracting(Statements.Line::description)
			.containsExactly("COMPRA LOJA CENTRO", "LOJA CENTRO", "FULANO - PIX", "Cheque 123", "FEE");
		assertThat(ofx.skipped()).isEqualTo(1);
	}

	@Test
	void keepsTheCalendarDayOfDtpostedWhateverTheZone() {
		assertThat(OfxParser.ofxDate("20261105000000[0:GMT]")).contains(LocalDate.of(2026, 11, 5));
		assertThat(OfxParser.ofxDate("20261105120000.000[-03:EST]")).contains(LocalDate.of(2026, 11, 5));
		assertThat(OfxParser.ofxDate("20261331")).isEmpty();
		assertThat(OfxParser.ofxDate("18001105")).isEmpty();
		assertThat(OfxParser.ofxDate(null)).isEmpty();
	}

	@Test
	void refusesAFileThatIsNotOfxAndRecognizesOnesThatAre() {
		assertThatThrownBy(() -> OfxParser.parse(utf8("data;valor\n01/01/2026;10"))).isInstanceOf(OfxParser.OfxException.class)
			.hasMessageContaining("OFX");
		assertThat(OfxParser.isOfx(utf8(bankSgml("")))).isTrue();
		assertThat(OfxParser.isOfx(utf8("data;valor"))).isFalse();
		assertThat(OfxParser.parse(utf8("<OFX></OFX>")).kind()).isEqualTo(OfxParser.Kind.UNKNOWN);
	}

	// ---- keys

	private static Statements.Line line(String fitid, String description, long cents) {
		return new Statements.Line(1, LocalDate.of(2026, 11, 3), description, cents, fitid);
	}

	@Test
	void usesTheFitidWhenUniqueAHashWithTheOccurrenceOtherwise() {
		List<Statements.Row> rows = Statements.keyLines(List.of(line("X1", "CAFE", -500), line("DUP", "CAFE", -500), line("DUP", "CAFE", -500),
			line(null, "CAFE", -500), line(null, "CAFE", -500)), false);

		assertThat(rows.get(0).importKey()).isEqualTo("f:X1");
		assertThat(rows.get(1).importKey()).matches("^h:.+:0$");
		assertThat(rows.get(2).importKey()).matches("^h:.+:1$");
		assertThat(rows.get(3).importKey()).endsWith(":2");
		assertThat(rows.stream().map(Statements.Row::importKey).distinct()).hasSize(5);
	}

	@Test
	void givesTheSameKeysToTheSameFileTwiceAndTheHashOfTheWeb() {
		List<Statements.Line> lines = List.of(line(null, "Padaria  Sol", -500), line(null, "Padaria Sol", -700));

		assertThat(Statements.keyLines(lines, false).stream().map(Statements.Row::importKey).toList())
			.isEqualTo(Statements.keyLines(lines, false).stream().map(Statements.Row::importKey).toList());
		// Computed with the web's stableHash (node): the keys of files imported before must not change.
		assertThat(StatementText.stableHash("hello")).isEqualTo("19jqrdkps12");
		assertThat(StatementText.stableHash("2026-11-03|-500|cafe")).isEqualTo("2g38hzas22z");
		assertThat(StatementText.stableHash("São João|é")).isEqualTo("1w5gujk0652");
		assertThat(Statements.isBalanceLine("Saldo do dia", -1)).isTrue();
		assertThat(Statements.isBalanceLine("S A L D O", -1)).isTrue();
		assertThat(Statements.isBalanceLine("Salário", 5)).isFalse();
		assertThat(Statements.isBalanceLine("Café", 0)).isTrue();
	}

	// ---- CSV

	private static StatementCsv.Mapping single(Delimiter delimiter, int skip, boolean header, int date, int description, int amount,
			DateFormat dateFormat, Decimal decimal, boolean invert) {
		return new StatementCsv.Mapping(delimiter, skip, header, date, description, AmountMode.SINGLE, amount, null, null, dateFormat, decimal, invert);
	}

	@Test
	void splitsQuotedFieldsWithDelimitersDoubledQuotesAndLineBreaksInside() {
		assertThat(StatementCsv.split("a;\"b;c\";\"d \"\"e\"\"\"\r\n\"x\ny\";2\n\n", Delimiter.SEMICOLON))
			.containsExactly(List.of("a", "b;c", "d \"e\""), List.of("x\ny", "2"));
		assertThat(StatementCsv.split("a\tb\rc\td", Delimiter.TAB)).containsExactly(List.of("a", "b"), List.of("c", "d"));
	}

	@Test
	void detectsTheDelimiter() {
		assertThat(StatementCsv.detectDelimiter("Data;Descrição;Valor\n01/11/2026;Padaria;-1,50\n")).isEqualTo(Delimiter.SEMICOLON);
		assertThat(StatementCsv.detectDelimiter("date,title,amount\n2026-11-01,\"Padaria, Sol\",1.50\n")).isEqualTo(Delimiter.COMMA);
		assertThat(StatementCsv.detectDelimiter("a\tb\tc\n1\t2\t3\n")).isEqualTo(Delimiter.TAB);
		assertThat(StatementCsv.detectDelimiter("nothing here")).isEqualTo(Delimiter.SEMICOLON);
	}

	@Test
	void readsAPtBrBankExportWithAPreambleAndSkipsBalanceLines() {
		String text = "Extrato Conta Corrente\nPeríodo;01/11/2026 a 30/11/2026\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n"
			+ "03/11/2026;Pix enviado;Fulano de Tal;-1.234,56;100,00\n04/11/2026;Pix recebido;Beltrana;250,00;350,00\n"
			+ "04/11/2026;Saldo do dia;;0,00;350,00\n";
		StatementCsv.Table csv = StatementCsv.read(latin1(text), null);
		StatementCsv.Mapping mapping = single(csv.delimiter(), 2, true, 0, 2, 3, DateFormat.DMY, Decimal.COMMA, false);

		assertThat(csv.delimiter()).isEqualTo(Delimiter.SEMICOLON);
		assertThat(StatementCsv.mappingProblem(mapping, 5)).isNull();
		StatementCsv.Result result = StatementCsv.apply(csv.rows(), mapping);

		assertThat(result.lines()).extracting(Statements.Line::date, Statements.Line::description, Statements.Line::amountCents)
			.containsExactly(org.assertj.core.groups.Tuple.tuple(LocalDate.of(2026, 11, 3), "Fulano de Tal", -123456L),
				org.assertj.core.groups.Tuple.tuple(LocalDate.of(2026, 11, 4), "Beltrana", 25000L));
		assertThat(result.skipped()).isEqualTo(1);
		assertThat(StatementCsv.width(csv.rows())).isEqualTo(5);
	}

	@Test
	void readsACardExportWithIsoDatesAndDotDecimalsInvertingPurchasesListedAsPositive() {
		String text = "date,title,amount\n2026-11-02,\"Mercado, Centro\",52.30\n2026-11-03,Pagamento recebido,-500.00\n";
		StatementCsv.Table csv = StatementCsv.read(utf8(text), Delimiter.COMMA);
		StatementCsv.Mapping mapping = single(Delimiter.COMMA, 0, true, 0, 1, 2, DateFormat.YMD, Decimal.DOT, true);

		assertThat(StatementCsv.apply(csv.rows(), mapping).lines()).extracting(Statements.Line::amountCents).containsExactly(-5230L, 50000L);
	}

	@Test
	void readsDebitAndCreditColumnsAndReportsUnreadableLines() {
		String text = "Data;Descrição;Débito;Crédito\n01/11/2026;Conta de luz;120,00;\n02/11/2026;Reembolso;;30,00\nontem;Quebrado;1,00;\n"
			+ ";Total;150,00;30,00\n05/11/2026;Valor ruim;abc;\n;;;\n";
		StatementCsv.Table csv = StatementCsv.read(utf8(text), null);
		StatementCsv.Mapping mapping = new StatementCsv.Mapping(Delimiter.SEMICOLON, 0, true, 0, 1, AmountMode.SPLIT, null, 2, 3,
			DateFormat.DMY, Decimal.COMMA, false);

		StatementCsv.Result result = StatementCsv.apply(csv.rows(), mapping);

		assertThat(result.lines()).extracting(Statements.Line::amountCents).containsExactly(-12000L, 3000L);
		assertThat(result.invalid()).extracting(StatementCsv.Invalid::line, StatementCsv.Invalid::reason)
			.containsExactly(org.assertj.core.groups.Tuple.tuple(4, "Data não reconhecida"),
				org.assertj.core.groups.Tuple.tuple(6, "Valor não reconhecido"));
		assertThat(result.skipped()).isEqualTo(1);
	}

	@Test
	void refusesAMappingThatPointsOutsideTheTable() {
		StatementCsv.Mapping ok = single(Delimiter.SEMICOLON, 0, true, 0, 1, 2, DateFormat.DMY, Decimal.COMMA, false);

		assertThat(StatementCsv.mappingProblem(ok, 3)).isNull();
		assertThat(StatementCsv.mappingProblem(single(Delimiter.SEMICOLON, 0, true, 0, 1, 9, DateFormat.DMY, Decimal.COMMA, false), 3))
			.contains("valor");
		assertThat(StatementCsv.mappingProblem(single(Delimiter.SEMICOLON, 0, true, 7, 1, 2, DateFormat.DMY, Decimal.COMMA, false), 3)).contains("data");
		assertThat(StatementCsv.mappingProblem(single(Delimiter.SEMICOLON, 0, true, 0, 7, 2, DateFormat.DMY, Decimal.COMMA, false), 3)).contains("descrição");
		assertThat(StatementCsv.mappingProblem(single(Delimiter.SEMICOLON, 101, true, 0, 1, 2, DateFormat.DMY, Decimal.COMMA, false), 3))
			.contains("ignorar");
		assertThat(StatementCsv.mappingProblem(single(Delimiter.SEMICOLON, 0, true, 0, 1, 2, DateFormat.DMY, Decimal.AUTO, false), 3)).contains("decimal");
		assertThat(StatementCsv.mappingProblem(single(null, 0, true, 0, 1, 2, DateFormat.DMY, Decimal.COMMA, false), 3)).contains("Separador");
		assertThat(StatementCsv.mappingProblem(new StatementCsv.Mapping(Delimiter.COMMA, 0, true, 0, 1, AmountMode.SPLIT, null, 2, null,
			DateFormat.DMY, Decimal.COMMA, false), 3)).contains("débito");
		assertThat(StatementCsv.mappingProblem(new StatementCsv.Mapping(Delimiter.COMMA, 0, true, 0, 1, null, null, null, null,
			DateFormat.DMY, Decimal.COMMA, false), 3)).contains("valor aparece");
		assertThat(StatementCsv.mappingProblem(new StatementCsv.Mapping(Delimiter.COMMA, 0, true, 0, 1, AmountMode.SINGLE, 2, null, null,
			null, Decimal.COMMA, false), 3)).contains("data");
	}

	// ---- matching

	private static Existing existing(UUID id, String date, long cents, String description, String key) {
		LocalDate day = LocalDate.parse(date);
		return new Existing(id, day, day, cents, description, key);
	}

	private static Statements.Line fileLine(int line, String date, String description, long cents, String fitid) {
		return new Statements.Line(line, LocalDate.parse(date), description, cents, fitid);
	}

	@Test
	void findsKeysImportedBeforeAndSimilarTransactionsWithinTwoDaysEachOnce() {
		List<Statements.Row> rows = Statements.keyLines(List.of(fileLine(1, "2026-11-03", "PADARIA SOL", -1500, "K1"),
			fileLine(2, "2026-11-05", "COMPRA CARTAO POSTO LUA", -20000, "K2"), fileLine(3, "2026-11-05", "CAFE", -500, "K3"),
			fileLine(4, "2026-11-05", "CAFE", -500, "K4"), fileLine(5, "2026-11-09", "MERCADO", -3000, "K5")), false);
		UUID[] id = {UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID()};
		List<Existing> existing = List.of(existing(id[0], "2026-11-03", -1500, "PADARIA SOL", "f:K1"),
			existing(id[1], "2026-11-07", -20000, "Posto Lua", null), existing(id[2], "2026-11-05", -500, "Café", null),
			existing(id[3], "2026-11-01", -3000, "Mercado", null));

		List<StatementMatch.Duplicate> found = StatementMatch.findDuplicates(rows, existing, 2);

		assertThat(found).containsExactly(new StatementMatch.Duplicate(StatementMatch.Reason.KEY, id[0]),
			new StatementMatch.Duplicate(StatementMatch.Reason.SIMILAR, id[1]),
			new StatementMatch.Duplicate(StatementMatch.Reason.SIMILAR, id[2]), null, null);
	}

	@Test
	void picksTheMostFrequentCategoryOfSimilarPastDescriptionsOfTheSameDirection() {
		UUID seven = UUID.randomUUID();
		UUID eight = UUID.randomUUID();
		UUID twenty = UUID.randomUUID();
		UUID ninetyNine = UUID.randomUUID();
		List<Categorized> history = List.of(new Categorized("Padaria Sol", -1000, seven), new Categorized("PADARIA SOL LTDA", -1200, seven),
			new Categorized("Padaria Sol", -900, eight), new Categorized("Salário Empresa", 500000, twenty),
			new Categorized("Posto Lua", -5000, ninetyNine), new Categorized("Zero", 0, seven));
		List<Statements.Row> rows = Statements.keyLines(new ArrayList<>(List.of(
			fileLine(1, "2026-11-01", "COMPRA CARTAO PADARIA SOL 0123", -1500, null), fileLine(2, "2026-11-01", "SALARIO EMPRESA FICTICIA", 600000, null),
			fileLine(3, "2026-11-01", "SALARIO EMPRESA", -100, null), fileLine(4, "2026-11-01", "POSTO LUA", -100, null),
			fileLine(5, "2026-11-01", "Desconhecido", -100, null))), false);

		List<UUID> found = StatementMatch.suggestCategories(rows, history,
			(id, income) -> income ? id.equals(twenty) : id.equals(seven) || id.equals(eight));

		assertThat(found).containsExactly(seven, twenty, null, null, null);
	}

}
