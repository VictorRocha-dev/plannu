package com.yelvo.plannu.ledger.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Statement files are untrusted: the CSV reader and the duplicate search must not grow with the square of what is sent.
 */
class StatementScaleTests {

	private static final Duration LIMIT = Duration.ofSeconds(3);

	@Test
	void aFieldOfBlankCharactersAndQuotesIsReadInLinearTime() {
		String spaces = "\"" + " ".repeat(2_000_000) + "x\"" + ";b\n";
		String quotes = "\"" + "\"\"".repeat(1_000_000) + "\"\n";
		assertTimeoutPreemptively(LIMIT, () -> {
			assertThat(StatementCsv.split(spaces, StatementCsv.Delimiter.SEMICOLON)).hasSize(1);
			StatementCsv.split(quotes, StatementCsv.Delimiter.SEMICOLON);
		});
	}

	@Test
	void splitKeepsQuotedDelimitersAndBlankFields() {
		List<List<String>> rows = StatementCsv.split("a;\"b;c\";;\"say \"\"hi\"\"\"\n 1 ;2\n", StatementCsv.Delimiter.SEMICOLON);
		assertThat(rows).hasSize(2);
		assertThat(rows.get(0)).containsExactly("a", "b;c", "", "say \"hi\"");
	}

	private static StatementMatch.Existing existing(int i, LocalDate date, long cents, String description) {
		return new StatementMatch.Existing(UUID.randomUUID(), date, date, cents, description, null);
	}

	private static Statements.Row row(int i, LocalDate date, long cents, String description) {
		return new Statements.Row(i, date, description, cents, null, "k" + i, null, false);
	}

	@Test
	void manyRowsAgainstManyTransactionsOfTheSameAmountStayBounded() {
		LocalDate day = LocalDate.of(2026, 12, 10);
		List<StatementMatch.Existing> existing = new ArrayList<>();
		List<Statements.Row> rows = new ArrayList<>();
		for (int i = 0; i < 5_000; i++) {
			existing.add(existing(i, day.plusDays(i % 3), -1_000, "Compra numero " + i + " loja"));
			rows.add(row(i + 1, day.plusDays(i % 3), -1_000, "Outra coisa " + i));
		}
		assertTimeoutPreemptively(LIMIT, () -> assertThat(StatementMatch.findDuplicates(rows, existing, 3)).hasSize(rows.size()));
	}

	@Test
	void eachExistingTransactionStandsForOneRowOnly() {
		LocalDate day = LocalDate.of(2026, 12, 10);
		List<StatementMatch.Existing> existing = List.of(existing(0, day, -450, "PADARIA CENTRAL"));
		List<Statements.Row> rows = List.of(row(1, day.plusDays(1), -450, "Padaria Central"), row(2, day, -450, "PADARIA CENTRAL"));

		List<StatementMatch.Duplicate> found = StatementMatch.findDuplicates(rows, existing, 3);

		assertThat(found.get(0)).isNotNull();
		assertThat(found.get(0).reason()).isEqualTo(StatementMatch.Reason.SIMILAR);
		assertThat(found.get(1)).isNull();
	}

}
