package com.yelvo.plannu.ledger.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.junit.jupiter.api.Test;

/**
 * A statement file is untrusted: descriptions and amounts can be megabytes long. None of the text rules may take
 * quadratic time on them (regex backtracking), so each case runs against a clock.
 */
class StatementHostileInputTests {

	private static final Duration LIMIT = Duration.ofSeconds(2);

	@Test
	void cardPaymentRuleStaysLinearOnAHugeDescription() {
		String hostile = "pag ".repeat(500_000);
		assertTimeoutPreemptively(LIMIT, () -> assertThat(StatementText.isCardPayment(hostile, 100)).isFalse());
	}

	@Test
	void cardPaymentRuleStillFindsThePaymentWordsWithinAReasonableGap() {
		assertThat(StatementText.isCardPayment("PAGAMENTO EFETUADO EM CONTA", 100)).isTrue();
		assertThat(StatementText.isCardPayment("PAG " + "x".repeat(100) + " fatura", 100)).isTrue();
	}

	@Test
	void amountWithAHugeRunOfSpacesIsRejectedQuickly() {
		String hostile = "1" + " ".repeat(300_000) + "x";
		assertTimeoutPreemptively(LIMIT, () -> assertThat(StatementText.parseAmountCents(hostile, StatementText.Decimal.AUTO)).isNull());
	}

	@Test
	void amountSuffixStillWorks() {
		assertThat(StatementText.parseAmountCents("12,50 D", StatementText.Decimal.AUTO)).isEqualTo(-1250);
		assertThat(StatementText.parseAmountCents("12,50c", StatementText.Decimal.AUTO)).isEqualTo(1250);
	}

	@Test
	void ofxWithAMegabyteDescriptionIsBoundedAndParsedQuickly() {
		String name = "PAG ".repeat(300_000);
		String ofx = "OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nENCODING:USASCII\r\nCHARSET:1252\r\n\r\n<OFX>\n"
			+ "<BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL\n<BANKTRANLIST><DTSTART>20261101<DTEND>20261130\n"
			+ "<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261105<TRNAMT>10.00<FITID>1<NAME>" + name + "</STMTTRN>\n"
			+ "</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>";
		assertTimeoutPreemptively(LIMIT, () -> {
			OfxParser.Statement statement = OfxParser.parse(ofx.getBytes(StandardCharsets.ISO_8859_1));
			assertThat(statement.lines()).hasSize(1);
			assertThat(statement.lines().get(0).description()).hasSizeLessThanOrEqualTo(StatementText.MAX_DESCRIPTION);
			assertThat(Statements.keyLines(statement.lines(), true)).hasSize(1);
		});
	}

	@Test
	void csvDescriptionIsBoundedToo() {
		String description = "x".repeat(StatementText.MAX_DESCRIPTION + 500);
		var mapping = new StatementCsv.Mapping(StatementCsv.Delimiter.SEMICOLON, 0, false, 0, 1,
			StatementCsv.AmountMode.SINGLE, 2, null, null, StatementText.DateFormat.DMY, StatementText.Decimal.COMMA, false);
		var result = StatementCsv.apply(java.util.List.of(java.util.List.of("05/11/2026", description, "10,00")), mapping);
		assertThat(result.lines().get(0).description()).hasSize(StatementText.MAX_DESCRIPTION);
	}

}
