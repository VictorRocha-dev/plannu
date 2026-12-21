package com.yelvo.plannu.reports.internal.rules;

import com.yelvo.plannu.reports.internal.rules.ReportPeriods.Period;
import java.util.ArrayList;
import java.util.List;

/**
 * Entradas, Saídas, Resultado and Saldo per period, from the balance before the first one: port of flowRows of
 * web/src/domain/reports.ts. The movements are already summed by period (the database does that).
 */
public final class FlowRows {

	/** What moved in a period: money in, money out (negative) and balance adjustments, which change only the balance. */
	public record Sums(long income, long expense, long adjustment) {

		public static final Sums NONE = new Sums(0, 0, 0);

		public Sums plus(Sums other) {
			return new Sums(income + other.income, expense + other.expense, adjustment + other.adjustment);
		}
	}

	public record Row(String key, String label, long income, long expense, long result, long balance) {
	}

	private FlowRows() {
	}

	public static List<Row> of(List<Period> periods, List<Sums> sums, long opening) {
		List<Row> rows = new ArrayList<>(periods.size());
		long balance = opening;
		for (int i = 0; i < periods.size(); i++) {
			Sums sum = sums.get(i);
			balance += sum.income() + sum.expense() + sum.adjustment();
			rows.add(new Row(periods.get(i).key(), periods.get(i).label(), sum.income(), sum.expense(),
				sum.income() + sum.expense(), balance));
		}
		return rows;
	}

}
