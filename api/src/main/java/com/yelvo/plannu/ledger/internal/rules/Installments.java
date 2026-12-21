package com.yelvo.plannu.ledger.internal.rules;

import java.util.ArrayList;
import java.util.List;

/**
 * Splits purchases into installments. Port of web/src/domain/installments.ts and splitInstallments in money.ts.
 */
public final class Installments {

	/** What the typed value of an installment purchase means: the whole purchase, or each installment. */
	public enum Value {
		TOTAL, EACH
	}

	private Installments() {
	}

	/** Splits a total into {@code n} installments in cents; the remainder goes to the first one. */
	public static List<Long> split(long totalCents, int n) {
		long sign = totalCents < 0 ? -1 : 1;
		long abs = Math.abs(totalCents);
		long base = abs / n;
		long rest = abs - base * n;
		List<Long> amounts = new ArrayList<>(n);
		for (int i = 0; i < n; i++) {
			amounts.add(sign * (i == 0 ? base + rest : base));
		}
		return amounts;
	}

	/** Value of every installment in cents. A null value means TOTAL. */
	public static List<Long> amounts(long cents, int count, Value value) {
		if (value == Value.EACH) {
			return java.util.Collections.nCopies(count, cents);
		}
		return split(cents, count);
	}

}
