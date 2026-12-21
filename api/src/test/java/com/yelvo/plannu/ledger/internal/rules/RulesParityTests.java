package com.yelvo.plannu.ledger.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Same inputs and expected outputs as web/test/domain.test.ts (and the series cases of mutations.test.ts): proof
 * that the Java port of the pure rules behaves like the TypeScript original.
 */
class RulesParityTests {

	private static final CardCycle ITAU = new CardCycle(4, 10);
	private static final CardCycle NUBANK = new CardCycle(5, 12);

	private static LocalDate d(String iso) {
		return LocalDate.parse(iso);
	}

	// describe("invoiceMonthFor")
	@Test
	void putsAPurchaseBeforeTheClosingDayInThisMonthsBill() {
		assertThat(Invoices.monthFor(d("2026-12-03"), ITAU)).isEqualTo(YearMonth.of(2026, 12));
	}

	@Test
	void movesAPurchaseOnOrAfterTheClosingDayToTheNextBill() {
		assertThat(Invoices.monthFor(d("2026-12-04"), ITAU)).isEqualTo(YearMonth.of(2027, 1));
		assertThat(Invoices.monthFor(d("2026-12-11"), ITAU)).isEqualTo(YearMonth.of(2027, 1));
	}

	@Test
	void addsAMonthWhenTheBillIsDueAfterTheMonthItCloses() {
		CardCycle late = new CardCycle(25, 5);
		assertThat(Invoices.monthFor(d("2026-12-10"), late)).isEqualTo(YearMonth.of(2027, 1));
		assertThat(Invoices.monthFor(d("2026-12-26"), late)).isEqualTo(YearMonth.of(2027, 2));
	}

	// describe("invoice dates")
	@Test
	void derivesClosingAndDueDates() {
		assertThat(Invoices.dueDate(YearMonth.of(2027, 1), ITAU)).isEqualTo(d("2027-01-10"));
		assertThat(Invoices.closingDate(YearMonth.of(2027, 1), ITAU)).isEqualTo(d("2027-01-04"));
		assertThat(Invoices.closingDate(YearMonth.of(2027, 1), new CardCycle(25, 5))).isEqualTo(d("2026-12-25"));
	}

	@Test
	void clampsDueDaysPastTheEndOfTheMonth() {
		assertThat(Invoices.dueDate(YearMonth.of(2027, 2), new CardCycle(20, 31))).isEqualTo(d("2027-02-28"));
	}

	@Test
	void tellsTheBillStatus() {
		YearMonth invoice = YearMonth.of(2027, 1);
		assertThat(Invoices.status(invoice, NUBANK, -1000, 0, d("2026-12-20"))).isEqualTo(Invoices.Status.OPEN);
		assertThat(Invoices.status(invoice, NUBANK, -1000, 0, d("2027-01-07"))).isEqualTo(Invoices.Status.CLOSED);
		assertThat(Invoices.status(invoice, NUBANK, -1000, 0, d("2027-01-13"))).isEqualTo(Invoices.Status.OVERDUE);
		assertThat(Invoices.status(invoice, NUBANK, -1000, 1000, d("2027-01-13"))).isEqualTo(Invoices.Status.PAID);
		assertThat(Invoices.status(invoice, NUBANK, -1000, 0, d("2026-11-01"))).isEqualTo(Invoices.Status.FUTURE);
	}

	@Test
	void anInvoiceWithNothingOwedAndNothingPaidIsPaidOnceClosed() {
		assertThat(Invoices.status(YearMonth.of(2027, 1), NUBANK, 0, 0, d("2027-01-07"))).isEqualTo(Invoices.Status.PAID);
		assertThat(Invoices.status(YearMonth.of(2027, 1), NUBANK, 500, 100, d("2027-01-01"))).isEqualTo(Invoices.Status.PAID);
	}

	// describe("money")
	@Test
	void splitsInstallmentsWithTheRemainderOnTheFirst() {
		assertThat(Installments.split(-10000, 3)).containsExactly(-3334L, -3333L, -3333L);
		assertThat(Installments.split(1000, 4)).containsExactly(250L, 250L, 250L, 250L);
	}

	// describe("dates")
	@Test
	void clampsMonthArithmetic() {
		assertThat(Periodicity.MONTHLY.occurrenceDate(d("2026-01-31"), 1)).isEqualTo(d("2026-02-28"));
		assertThat(Periodicity.MONTHLY.occurrenceDate(d("2026-12-20"), 2)).isEqualTo(d("2027-02-20"));
		assertThat(Periodicity.BIWEEKLY.occurrenceDate(d("2026-12-20"), 1)).isEqualTo(d("2027-01-04"));
	}

	// mutations.test.ts: installments and fixed series
	@Test
	void installmentAmountsFollowWhatTheTypedValueMeans() {
		assertThat(Installments.amounts(-14990, 4, Installments.Value.TOTAL)).containsExactly(-3749L, -3747L, -3747L, -3747L);
		assertThat(Installments.amounts(-14920, 5, Installments.Value.EACH)).containsOnly(-14920L).hasSize(5);
		assertThat(Installments.amounts(-74600, 5, Installments.Value.TOTAL)).containsOnly(-14920L).hasSize(5);
	}

	@Test
	void writesAboutFiveYearsOfAFixedSeries() {
		assertThat(Periodicity.MONTHLY.fixedHorizon()).isEqualTo(60);
		assertThat(Periodicity.BIMONTHLY.fixedHorizon()).isEqualTo(30);
		assertThat(Periodicity.QUARTERLY.fixedHorizon()).isEqualTo(20);
		assertThat(Periodicity.SEMIANNUAL.fixedHorizon()).isEqualTo(10);
		assertThat(Periodicity.YEARLY.fixedHorizon()).isEqualTo(5);
		assertThat(Periodicity.DAILY.fixedHorizon()).isEqualTo(1825);
		assertThat(Periodicity.WEEKLY.fixedHorizon()).isEqualTo(261);
		assertThat(Periodicity.BIWEEKLY.fixedHorizon()).isEqualTo(122);
	}

	@Test
	void cardInstallmentsLandOnConsecutiveInvoices() {
		// "Relógio": bought 2026-08-21, 5 installments, card closing day 4, due day 10.
		CardCycle card = new CardCycle(4, 10);
		YearMonth first = Invoices.monthFor(d("2026-08-21"), card);
		List<YearMonth> invoices = java.util.stream.IntStream.range(0, 5).mapToObj(first::plusMonths).toList();
		assertThat(invoices).containsExactly(YearMonth.of(2026, 9), YearMonth.of(2026, 10), YearMonth.of(2026, 11),
			YearMonth.of(2026, 12), YearMonth.of(2027, 1));
		assertThat(Periodicity.MONTHLY.occurrenceDate(d("2026-08-21"), 4)).isEqualTo(d("2026-12-21"));
	}

}
