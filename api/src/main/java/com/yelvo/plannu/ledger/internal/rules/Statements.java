package com.yelvo.plannu.ledger.internal.rules;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * A bank or card statement brought from a file (OFX or CSV), before it becomes transactions. Port of
 * web/src/domain/import/statement.ts. Pure, no I/O.
 */
public final class Statements {

	public static final int MAX_BYTES = 5 * 1024 * 1024;
	public static final int MAX_ROWS = 5000;

	/** One line of the file, as read. {@code line} is its position (1-based); {@code amountCents} is signed. */
	public record Line(int line, LocalDate date, String description, long amountCents, String fitid) {
	}

	/**
	 * A line with what identifies it and what the app can tell about it.
	 *
	 * @param importKey the same file twice gives the same keys: the FITID, or a hash of date, amount and description and
	 *        its occurrence
	 * @param cardPayment "PAGAMENTO RECEBIDO" on a card: the bill payment, which the app records from the account
	 */
	public record Row(int line, LocalDate date, String description, long amountCents, String fitid, String importKey,
			StatementText.Installment installment, boolean cardPayment) {
	}

	private static final Pattern BALANCE = Pattern.compile("^s ?a ?l ?d ?o\\b");

	private Statements() {
	}

	/**
	 * Keys of the lines. A FITID is used when it is unique in the file: some banks repeat it (or leave it out), and then the
	 * line's hash with its occurrence index takes its place, so two equal coffees on the same day stay two rows.
	 */
	public static List<Row> keyLines(List<Line> lines, boolean card) {
		Map<String, Integer> fitidCount = new HashMap<>();
		for (Line l : lines) {
			if (l.fitid() != null && !l.fitid().isEmpty()) {
				fitidCount.merge(l.fitid(), 1, Integer::sum);
			}
		}
		Map<String, Integer> seen = new HashMap<>();
		return lines.stream().map(l -> {
			String description = StatementText.cleanDescription(l.description());
			String key;
			if (l.fitid() != null && !l.fitid().isEmpty() && fitidCount.get(l.fitid()) == 1) {
				key = "f:" + (l.fitid().length() > 120 ? l.fitid().substring(0, 120) : l.fitid());
			}
			else {
				String base = StatementText.stableHash(l.date() + "|" + l.amountCents() + "|" + StatementText.foldText(description));
				int n = seen.getOrDefault(base, 0);
				seen.put(base, n + 1);
				key = "h:" + base + ":" + n;
			}
			return new Row(l.line(), l.date(), description, l.amountCents(), l.fitid(), key, StatementText.installmentOf(description),
				card && StatementText.isCardPayment(description, l.amountCents()));
		}).toList();
	}

	/** Balance lines some banks put among the transactions ("SALDO ANTERIOR", "Saldo do dia") and zero amounts are not transactions. */
	public static boolean isBalanceLine(String description, long amountCents) {
		return amountCents == 0 || BALANCE.matcher(StatementText.foldText(description)).find();
	}

}
