package com.yelvo.plannu.demo.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * The story of the example account, without a database: what it must hold on any day of the year, and that it is the same
 * account when it is written twice on the same day.
 */
class DemoStoryTests {

	private static final LocalDate TODAY = LocalDate.of(2026, 12, 22);

	private static List<String> signature(Story story) {
		return story.transactions.stream()
			.map(t -> t.type + "|" + t.description + "|" + t.amountCents + "|" + t.date + "|" + t.paid + "|" + t.invoiceMonth)
			.toList();
	}

	@Test
	void theSameDayGivesTheSameAccount() {
		Story one = DemoStory.of(TODAY);
		Story two = DemoStory.of(TODAY);

		assertThat(signature(one)).isEqualTo(signature(two));
		assertThat(one.reserve.targetCents()).isEqualTo(two.reserve.targetCents());
		assertThat(one.appointments).extracting(Story.Appointment::title).isEqualTo(two.appointments.stream().map(Story.Appointment::title).toList());
	}

	@Test
	void everyDayOfTheYearMakesAnAccountThatHoldsTogether() {
		for (LocalDate start = LocalDate.of(2027, 1, 1); start.isBefore(LocalDate.of(2028, 3, 2)); start = start.plusDays(1)) {
			LocalDate day = start;
			Story story = DemoStory.of(day);

			assertThat(story.transactions).as(day.toString()).hasSizeGreaterThan(400);
			assertThat(story.transactions).allSatisfy(t -> assertThat(t.id).isNotNull());
			// Twelve months of history that end today: the oldest row is on the first day of the month eleven months ago.
			assertThat(story.transactions.getFirst().date).as(day.toString()).isEqualTo(day.minusMonths(11).withDayOfMonth(1));
			// Nothing spent in the future except what is scheduled (bills, installments, the light bill).
			assertThat(story.transactions.stream().filter(t -> t.date.isAfter(day.plusDays(10)) && t.seriesId == null)).as(day.toString()).isEmpty();
		}
	}

	@Test
	void theLedgerRespectsTheRulesOfTheTable() {
		Story story = DemoStory.of(TODAY);
		Set<UUID> accounts = new HashSet<>();
		story.accounts.forEach(a -> accounts.add(a.id()));
		Set<UUID> cards = new HashSet<>();
		story.cards.forEach(c -> cards.add(c.id()));
		Set<UUID> parts = new HashSet<>();
		story.parts.forEach(p -> parts.add(p.id()));
		Set<UUID> categories = new HashSet<>();
		story.categories.forEach(c -> categories.add(c.id()));

		for (Story.Tx t : story.transactions) {
			// One origin, except a bill payment that is on both.
			assertThat((t.accountId == null) != (t.cardId == null) || t.type.equals("INVOICE_PAYMENT")).as(t.description).isTrue();
			assertThat(t.accountId == null || accounts.contains(t.accountId)).isTrue();
			assertThat(t.toAccountId == null || accounts.contains(t.toAccountId)).isTrue();
			assertThat(t.cardId == null || cards.contains(t.cardId)).isTrue();
			assertThat(t.categoryId == null || categories.contains(t.categoryId)).isTrue();
			assertThat((t.budgetRule != null && t.budgetRule.equals("PART")) == (t.budgetPartId != null)).isTrue();
			assertThat(t.budgetPartId == null || parts.contains(t.budgetPartId)).isTrue();
			assertThat(t.cardId == null || t.type.equals("INVOICE_PAYMENT") || t.invoiceMonth != null).isTrue();
			assertThat(t.type.equals("EXPENSE") ? t.amountCents < 0 : t.type.equals("INCOME") ? t.amountCents > 0 : true).as(t.description).isTrue();
		}
		assertThat(story.transactions.stream().map(t -> t.id).distinct()).hasSameSizeAs(story.transactions);
	}

	@Test
	void everyBillAlreadyDueWasPaidInFullAndTheNextOnesWereNot() {
		Story story = DemoStory.of(TODAY);
		Map<String, Long> owed = new HashMap<>();
		Map<String, Long> paid = new HashMap<>();
		for (Story.Tx t : story.transactions) {
			if (t.cardId != null) {
				(t.type.equals("INVOICE_PAYMENT") ? paid : owed).merge(t.cardId + "|" + t.invoiceMonth, t.amountCents, Long::sum);
			}
		}

		assertThat(paid).isNotEmpty();
		paid.forEach((key, cents) -> assertThat(cents).as(key).isEqualTo(owed.get(key)));
		// The invoice of the month of today, or the next, is still open: more bills exist than were paid.
		assertThat(owed.size()).isGreaterThan(paid.size());
		assertThat(story.transactions.stream().filter(t -> t.type.equals("INVOICE_PAYMENT")).map(t -> t.date)).allSatisfy(d -> assertThat(d).isBeforeOrEqualTo(TODAY));
	}

	@Test
	void installmentsAreWholeSeriesOnConsecutiveBills() {
		Story story = DemoStory.of(TODAY);
		Map<UUID, List<Story.Tx>> series = new HashMap<>();
		story.transactions.stream().filter(t -> "INSTALLMENT".equals(t.seriesKind)).forEach(t -> series.computeIfAbsent(t.seriesId, k -> new java.util.ArrayList<>()).add(t));

		assertThat(series).hasSize(4);
		series.values().forEach(rows -> {
			assertThat(rows).hasSize(rows.getFirst().installmentTotal);
			for (int i = 0; i < rows.size(); i++) {
				assertThat(rows.get(i).installmentNumber).isEqualTo(i + 1);
				assertThat(YearMonth.parse(rows.get(i).invoiceMonth)).isEqualTo(YearMonth.parse(rows.getFirst().invoiceMonth).plusMonths(i));
				assertThat(rows.get(i).purchaseDate).isEqualTo(rows.getFirst().purchaseDate);
			}
		});
	}

	@Test
	void theReserveIsHalfWayAndTheMoneyAddsUp() {
		Story story = DemoStory.of(TODAY);
		long saved = story.transactions.stream().filter(t -> t.accountId != null && t.accountId.equals(story.reserve.accountId()) && !"TRANSFER".equals(t.type)
			|| t.toAccountId != null && t.toAccountId.equals(story.reserve.accountId())).mapToLong(t -> t.amountCents).sum()
			- story.transactions.stream().filter(t -> "TRANSFER".equals(t.type) && story.reserve.accountId().equals(t.accountId)).mapToLong(t -> t.amountCents).sum();

		assertThat(story.reserve.celebratedCents()).isEqualTo(saved);
		assertThat((double) saved / story.reserve.targetCents()).isBetween(0.45, 0.55);
		assertThat(story.reserve.targetCents() % 50_000).isZero();
		assertThat(story.reserve.yieldSince()).isEqualTo(TODAY.minusDays(1));
	}

	@Test
	void theCheckingAccountNeverGoesBelowZeroAndIsHealthyToday() {
		Story story = DemoStory.of(TODAY);
		UUID checking = story.accounts.getFirst().id();
		long balance = 0;
		long lowest = Long.MAX_VALUE;
		for (Story.Tx t : story.transactions) {
			if (t.date.isAfter(TODAY) || !t.paid) {
				continue;
			}
			if (checking.equals(t.accountId)) {
				balance += "TRANSFER".equals(t.type) ? -t.amountCents : t.amountCents;
			}
			if (checking.equals(t.toAccountId)) {
				balance += t.amountCents;
			}
			lowest = Math.min(lowest, balance);
		}

		assertThat(lowest).isGreaterThanOrEqualTo(0);
		assertThat(balance).isBetween(100_000L, 3_000_000L);
	}

	@Test
	void thePortfolioIsSmallAndComplete() {
		Story story = DemoStory.of(TODAY);

		assertThat(story.investments).extracting(Story.Investment::assetClass).containsExactlyInAnyOrder("FIXED", "FIXED", "FIXED", "FUND", "CRYPTO");
		assertThat(story.investments.stream().filter(i -> i.assetClass().equals("FIXED"))).allSatisfy(i -> {
			assertThat(i.maturity()).isAfter(TODAY);
			assertThat(i.rate()).isPositive();
		});
		assertThat(story.moves).allSatisfy(m -> assertThat(m.date()).isBeforeOrEqualTo(TODAY));
		// Each buy has its money in the ledger.
		Set<UUID> posted = new HashSet<>();
		story.transactions.stream().filter(t -> t.investmentMoveId != null).forEach(t -> posted.add(t.investmentMoveId));
		assertThat(story.moves.stream().filter(m -> m.kind().equals("BUY")).map(Story.Move::id)).allSatisfy(id -> assertThat(posted).contains(id));
	}

	@Test
	void theBudgetPlacesTheExpensesAndKeepsTheSavingPart() {
		Story story = DemoStory.of(TODAY);

		assertThat(story.parts).extracting(Story.Part::kind).contains("SAVING");
		assertThat(story.parts.stream().mapToLong(Story.Part::amountCents).sum()).isLessThan(story.budget.totalCents());
		assertThat(story.transactions.stream().filter(t -> "PART".equals(t.budgetRule)).count()).isGreaterThan(200);
		assertThat(story.transactions.stream().filter(t -> "FREE".equals(t.budgetRule)).count()).isPositive();
	}

	@Test
	void idsKeepTheOrderTheyWereMadeIn() {
		UUID previous = DemoStory.nextId();
		for (int i = 0; i < 20_000; i++) {
			UUID next = DemoStory.nextId();
			assertThat(next.compareTo(previous)).isPositive();
			assertThat(next.version()).isEqualTo(7);
			previous = next;
		}
	}

	@Test
	void theInvoiceRuleIsTheOneOfTheLedger() {
		// Closes on the 3rd, due on the 10th: bought before the 3rd is the bill of this month, on the 3rd or after, of the next.
		assertThat(DemoStory.invoiceOf(LocalDate.of(2026, 5, 2), 3, 10)).isEqualTo(YearMonth.of(2026, 5));
		assertThat(DemoStory.invoiceOf(LocalDate.of(2026, 5, 3), 3, 10)).isEqualTo(YearMonth.of(2026, 6));
		// Closes on the 20th, due on the 27th of the same cycle; and a due day before the closing is the month after.
		assertThat(DemoStory.invoiceOf(LocalDate.of(2026, 12, 21), 20, 27)).isEqualTo(YearMonth.of(2027, 1));
		assertThat(DemoStory.invoiceOf(LocalDate.of(2026, 12, 10), 20, 5)).isEqualTo(YearMonth.of(2027, 1));
	}


	/** Income and spending of a month, as the reports count them (by the date of the item; transfers and bill payments are not spending). */
	private static long[] monthProfile(Story story, YearMonth month) {
		long income = 0;
		long spending = 0;
		for (Story.Tx t : story.transactions) {
			if (!YearMonth.from(t.date).equals(month) || t.date.isAfter(TODAY)) {
				continue;
			}
			if ("INCOME".equals(t.type)) {
				income += t.amountCents;
			}
			else if ("EXPENSE".equals(t.type)) {
				spending += -t.amountCents;
			}
		}
		return new long[] {income, spending};
	}

	@Test
	void everyMonthIsHealthyWithTheSameShapeAndNaturalVariation() {
		Story story = DemoStory.of(TODAY);
		List<Long> incomes = new java.util.ArrayList<>();
		java.util.Set<Long> distinctSpending = new HashSet<>();
		for (YearMonth month = YearMonth.from(TODAY).minusMonths(10); month.isBefore(YearMonth.from(TODAY)); month = month.plusMonths(1)) {
			long[] profile = monthProfile(story, month);
			double share = (double) profile[1] / profile[0];
			assertThat(profile[0]).as("income of " + month).isBetween(900_000L, 1_100_000L);
			assertThat(share).as("spending share of " + month + " (" + profile[0] + " in, " + profile[1] + " out)").isBetween(0.62, 0.90);
			incomes.add(profile[0]);
			distinctSpending.add(profile[1]);
		}
		assertThat(distinctSpending).hasSizeGreaterThan(6);
		assertThat(incomes.stream().mapToLong(Long::longValue).average().orElse(0)).isBetween(920_000.0, 990_000.0);
	}

	@Test
	void todayIsAHealthyMonthAndOnePartOfTheBudgetIsSlightlyOver() {
		Story story = DemoStory.of(TODAY);
		YearMonth month = YearMonth.from(TODAY);
		long[] profile = monthProfile(story, month);
		assertThat(profile[0]).as("income so far").isBetween(850_000L, 1_050_000L);
		assertThat((double) profile[1] / 930_000).as("spending against R$ 9.300 (" + profile[1] + ")").isBetween(0.7, 0.92);

		Map<UUID, Long> spent = new HashMap<>();
		for (Story.Tx t : story.transactions) {
			if ("EXPENSE".equals(t.type) && YearMonth.from(t.date).equals(month) && t.budgetPartId != null) {
				spent.merge(t.budgetPartId, -t.amountCents, Long::sum);
			}
		}
		int over = 0;
		for (Story.Part part : story.parts) {
			long used = spent.getOrDefault(part.id(), 0L);
			if ("SPENDING".equals(part.kind()) && used > part.amountCents()) {
				over++;
				assertThat((double) used / part.amountCents()).as("how far over " + part.name()).isLessThan(1.25);
			}
		}
		assertThat(over).as("parts over budget this month").isBetween(1, 2);
	}

	@Test
	void theReserveGrowsEveryMonthWithoutAWithdrawal() {
		Story story = DemoStory.of(TODAY);
		UUID reserve = story.reserve.accountId();
		assertThat(story.transactions.stream().filter(t -> "WITHDRAWAL".equals(t.reserveKind))).isEmpty();
		assertThat(story.transactions.stream().filter(t -> "DEPOSIT".equals(t.reserveKind)).count()).isGreaterThanOrEqualTo(11);
		assertThat(reserve).isNotNull();
	}

	@Test
	void bitcoinIsBoughtBelowTodaysPriceForAModestGain() {
		Story story = DemoStory.of(TODAY, 400_000.0);
		Story.Move buy = story.moves.stream().filter(m -> m.quantity() != null).findFirst().orElseThrow();
		double cost = buy.amountCents() / 100.0;
		double worth = buy.quantity() * 400_000.0;
		assertThat(worth / cost - 1).isBetween(0.04, 0.12);
		assertThat(DemoStory.of(TODAY, null).moves).hasSameSizeAs(story.moves);
	}

}
