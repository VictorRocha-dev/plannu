package com.yelvo.plannu.ledger.internal.rules;

import com.yelvo.plannu.ledger.internal.rules.StatementText.DateFormat;
import com.yelvo.plannu.ledger.internal.rules.StatementText.Decimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * CSV statements: delimiter detection, quoted fields, pt-BR and ISO dates, "1.234,56" and "-12.50" amounts. The person
 * maps the columns (date, description, and one amount column or debit and credit columns). Port of
 * web/src/domain/import/statement-csv.ts. Pure, no I/O.
 */
public final class StatementCsv {

	public enum Delimiter {
		SEMICOLON(';'), COMMA(','), TAB('\t');

		private final char symbol;

		Delimiter(char symbol) {
			this.symbol = symbol;
		}

		public char symbol() {
			return symbol;
		}
	}

	public enum AmountMode {
		SINGLE, SPLIT
	}

	/**
	 * Where each piece is in the table. {@code skip}: lines before the first one of the table (bank title, period, account
	 * number). {@code header}: the first line of the table holds the column names. {@code invert}: cards that list purchases
	 * as positive amounts. Columns are 0-based; {@code amount} is used by SINGLE, {@code debit} and {@code credit} by SPLIT.
	 */
	public record Mapping(Delimiter delimiter, int skip, boolean header, int date, int description, AmountMode amountMode,
			Integer amount, Integer debit, Integer credit, DateFormat dateFormat, Decimal decimal, boolean invert) {
	}

	public record Invalid(int line, String reason) {
	}

	public record Result(List<Statements.Line> lines, int skipped, List<Invalid> invalid) {
	}

	/** The file read: the delimiter that was used and the rows of fields. */
	public record Table(StatementText.Encoding encoding, Delimiter delimiter, List<List<String>> rows) {
	}

	/** Rows of a file are read up to this many fields in a row: a file made to blow the memory is not a statement. */
	private static final int MAX_FIELD_LENGTH = 10_000;

	private StatementCsv() {
	}

	/** Splits CSV text into rows of fields: quotes, doubled quotes inside them, line breaks inside quotes, CRLF. */
	public static List<List<String>> split(String text, Delimiter delimiter) {
		List<List<String>> rows = new ArrayList<>();
		List<String> row = new ArrayList<>();
		StringBuilder value = new StringBuilder();
		// Whether the field so far is only white space (a quote opens a field only then). Kept as it grows: asking the text each
		// time a quote comes made a field of spaces followed by thousands of quotes quadratic.
		boolean blank = true;
		boolean quoted = false;
		char sep = delimiter.symbol();
		for (int i = 0; i < text.length(); i++) {
			char ch = text.charAt(i);
			if (quoted) {
				if (ch == '"') {
					if (i + 1 < text.length() && text.charAt(i + 1) == '"') {
						if (value.length() < MAX_FIELD_LENGTH) {
							value.append('"');
							blank = false;
						}
						i++;
					}
					else {
						quoted = false;
					}
				}
				else if (value.length() < MAX_FIELD_LENGTH) {
					value.append(ch);
					blank &= Character.isWhitespace(ch);
				}
				continue;
			}
			if (ch == '"' && blank) {
				quoted = true;
				value.setLength(0);
			}
			else if (ch == sep) {
				row.add(value.toString().strip());
				value.setLength(0);
				blank = true;
			}
			else if (ch == '\n' || ch == '\r') {
				if (ch == '\r' && i + 1 < text.length() && text.charAt(i + 1) == '\n') {
					i++;
				}
				row.add(value.toString().strip());
				rows.add(row);
				row = new ArrayList<>();
				value.setLength(0);
				blank = true;
			}
			else if (value.length() < MAX_FIELD_LENGTH) {
				value.append(ch);
				blank &= Character.isWhitespace(ch);
			}
		}
		if (value.length() > 0 || !row.isEmpty()) {
			row.add(value.toString().strip());
			rows.add(row);
		}
		return rows.stream().filter(r -> r.stream().anyMatch(cell -> !cell.isEmpty())).toList();
	}

	/** The delimiter that splits the first lines into the most stable number of columns (more than one). */
	public static Delimiter detectDelimiter(String text) {
		String sample = text.length() > 20000 ? text.substring(0, 20000) : text;
		Delimiter best = Delimiter.SEMICOLON;
		int bestScore = -1;
		for (Delimiter delimiter : Delimiter.values()) {
			List<Integer> counts = split(sample, delimiter).stream().limit(30).map(List::size).filter(n -> n > 1).toList();
			if (counts.isEmpty()) {
				continue;
			}
			int mode = modeOf(counts);
			int score = (int) counts.stream().filter(n -> n == mode).count() * 10 + mode;
			if (score > bestScore) {
				best = delimiter;
				bestScore = score;
			}
		}
		return best;
	}

	/** Most frequent value; on a tie the larger one. */
	private static int modeOf(List<Integer> values) {
		Map<Integer, Integer> freq = new HashMap<>();
		values.forEach(v -> freq.merge(v, 1, Integer::sum));
		return freq.entrySet().stream().sorted((a, b) -> b.getValue() != a.getValue().intValue() ? b.getValue() - a.getValue() : b.getKey() - a.getKey())
			.findFirst().orElseThrow().getKey();
	}

	public static Table read(byte[] bytes, Delimiter delimiter) {
		StatementText.Decoded decoded = StatementText.decodeBytes(bytes, null);
		Delimiter chosen = delimiter != null ? delimiter : detectDelimiter(decoded.text());
		return new Table(decoded.encoding(), chosen, split(decoded.text(), chosen));
	}

	/** Problems that make a mapping unusable for a table of {@code width} columns; null when it is fine. */
	public static String mappingProblem(Mapping m, int width) {
		if (m.delimiter() == null) {
			return "Separador inválido.";
		}
		if (m.skip() < 0 || m.skip() > 100) {
			return "Linhas a ignorar inválidas.";
		}
		if (!inRange(m.date(), width)) {
			return "Escolha a coluna da data.";
		}
		if (!inRange(m.description(), width)) {
			return "Escolha a coluna da descrição.";
		}
		if (m.amountMode() == null) {
			return "Escolha como o valor aparece.";
		}
		if (m.amountMode() == AmountMode.SINGLE && !inRange(m.amount(), width)) {
			return "Escolha a coluna do valor.";
		}
		if (m.amountMode() == AmountMode.SPLIT && (!inRange(m.debit(), width) || !inRange(m.credit(), width))) {
			return "Escolha as colunas de débito e de crédito.";
		}
		if (m.dateFormat() == null) {
			return "Formato de data inválido.";
		}
		if (m.decimal() == null || m.decimal() == Decimal.AUTO) {
			return "Separador decimal inválido.";
		}
		return null;
	}

	private static boolean inRange(Integer v, int width) {
		return v != null && v >= 0 && v < width;
	}

	private static String cell(List<String> row, Integer column) {
		return column != null && column < row.size() ? row.get(column) : "";
	}

	/** Rows of the table as statement lines. Empty and balance lines are skipped; unreadable ones are reported. */
	public static Result apply(List<List<String>> rows, Mapping m) {
		List<Statements.Line> lines = new ArrayList<>();
		List<Invalid> invalid = new ArrayList<>();
		int skipped = 0;
		int from = m.skip() + (m.header() ? 1 : 0);
		for (int i = 0; from + i < rows.size(); i++) {
			List<String> r = rows.get(from + i);
			int line = from + i + 1;
			String dateText = cell(r, m.date());
			String description = StatementText.boundDescription(cell(r, m.description()).strip());
			Long amount;
			if (m.amountMode() == AmountMode.SPLIT) {
				String debit = cell(r, m.debit()).strip();
				String credit = cell(r, m.credit()).strip();
				Long d = debit.isEmpty() ? Long.valueOf(0) : StatementText.parseAmountCents(debit, m.decimal());
				Long c = credit.isEmpty() ? Long.valueOf(0) : StatementText.parseAmountCents(credit, m.decimal());
				amount = d == null || c == null ? null : Math.abs(c) - Math.abs(d);
				if (debit.isEmpty() && credit.isEmpty()) {
					amount = 0L;
				}
			}
			else {
				String text = cell(r, m.amount()).strip();
				amount = text.isEmpty() ? Long.valueOf(0) : StatementText.parseAmountCents(text, m.decimal());
			}
			if (dateText.isBlank() && (amount == null || amount == 0)) {
				skipped++;
				continue;
			}
			Optional<LocalDate> date = StatementText.parseDateText(dateText, m.dateFormat());
			if (date.isEmpty()) {
				// A total or footer line has no date: left out without a warning when it has no description either.
				if (dateText.isBlank() || Pattern.compile("total", Pattern.CASE_INSENSITIVE).matcher(description + dateText).find()) {
					skipped++;
				}
				else {
					invalid.add(new Invalid(line, "Data não reconhecida"));
				}
				continue;
			}
			if (amount == null) {
				invalid.add(new Invalid(line, "Valor não reconhecido"));
				continue;
			}
			if (Statements.isBalanceLine(description, amount)) {
				skipped++;
				continue;
			}
			lines.add(new Statements.Line(line, date.get(), description.isEmpty() ? "Sem descrição" : description, m.invert() ? -amount : amount, null));
		}
		return new Result(lines, skipped, invalid);
	}

	/** Width of the widest of the first rows of the table. */
	public static int width(List<List<String>> rows) {
		return rows.stream().limit(200).mapToInt(List::size).max().orElse(0);
	}

}
