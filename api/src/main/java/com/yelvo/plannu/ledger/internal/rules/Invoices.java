package com.yelvo.plannu.ledger.internal.rules;

import java.time.LocalDate;
import java.time.YearMonth;

/**
 * Card invoice dates and status. Port of web/src/domain/invoice.ts. An invoice is named by the month it is due.
 */
public final class Invoices {

	public enum Status {
		OPEN, CLOSED, PAID, OVERDUE, FUTURE
	}

	private Invoices() {
	}

	/**
	 * Invoice a card purchase falls into. A purchase on or after the closing day goes to the next cycle. When the
	 * due day is not after the closing day, the bill is due in the month after it closes.
	 */
	public static YearMonth monthFor(LocalDate purchase, CardCycle card) {
		YearMonth purchaseMonth = YearMonth.from(purchase);
		YearMonth closesIn = purchase.getDayOfMonth() >= card.closingDay() ? purchaseMonth.plusMonths(1) : purchaseMonth;
		return card.dueDay() > card.closingDay() ? closesIn : closesIn.plusMonths(1);
	}

	public static LocalDate dueDate(YearMonth invoice, CardCycle card) {
		return dayOf(invoice, card.dueDay());
	}

	public static LocalDate closingDate(YearMonth invoice, CardCycle card) {
		YearMonth closesIn = card.dueDay() > card.closingDay() ? invoice : invoice.minusMonths(1);
		return dayOf(closesIn, card.closingDay());
	}

	/** Status shown on the invoice header, from its dates, total and what was paid. */
	public static Status status(YearMonth invoice, CardCycle card, long totalCents, long paidCents, LocalDate today) {
		long owed = -totalCents;
		if (owed > 0 && paidCents >= owed) {
			return Status.PAID;
		}
		if (owed <= 0 && paidCents > 0) {
			return Status.PAID;
		}
		LocalDate closing = closingDate(invoice, card);
		LocalDate due = dueDate(invoice, card);
		LocalDate previousClosing = closingDate(invoice.minusMonths(1), card);
		if (today.isBefore(previousClosing)) {
			return Status.FUTURE;
		}
		if (today.isBefore(closing)) {
			return Status.OPEN;
		}
		if (today.isAfter(due) && owed > paidCents) {
			return Status.OVERDUE;
		}
		if (owed <= 0) {
			return Status.PAID;
		}
		return Status.CLOSED;
	}

	/** Day {@code day} of the month, clamped to its last day (31 becomes 28, 29 or 30). */
	static LocalDate dayOf(YearMonth month, int day) {
		return month.atDay(Math.min(day, month.lengthOfMonth()));
	}

}
