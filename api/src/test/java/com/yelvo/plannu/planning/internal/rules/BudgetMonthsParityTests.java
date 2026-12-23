package com.yelvo.plannu.planning.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.planning.BudgetPlace;
import com.yelvo.plannu.planning.SpendingEntry;
import com.yelvo.plannu.planning.internal.dto.PartKind;
import com.yelvo.plannu.planning.internal.rules.BudgetMonths.Figures;
import com.yelvo.plannu.planning.internal.rules.BudgetMonths.MonthValues;
import com.yelvo.plannu.planning.internal.rules.BudgetMonths.Part;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Same inputs and expected outputs as the budgetMonth cases of web/test/budget.test.ts: proof that the Java port of
 * the rule behaves like the TypeScript original.
 */
class BudgetMonthsParityTests {

	private static final UUID FIXED = new UUID(0, 1);
	private static final UUID DAILY = new UUID(0, 2);
	private static final UUID SAVING = new UUID(0, 3);

	private static long reais(long value) {
		return value * 100;
	}

	/** R$ 8.800 in three parts, which leaves R$ 2.000 in "Livre". */
	private static final List<Part> PLAN = List.of(
		new Part(FIXED, "Contas fixas", "home", BudgetMonths.PART_COLORS.get(0), PartKind.SPENDING, reais(4000)),
		new Part(DAILY, "Dia a dia", "cart", BudgetMonths.PART_COLORS.get(1), PartKind.SPENDING, reais(2000)),
		new Part(SAVING, "Guardar", "piggy", BudgetMonths.PART_COLORS.get(2), PartKind.SAVING, reais(800)));

	private static SpendingEntry spent(BudgetPlace place, long value) {
		return spent(place, value, 0);
	}

	private static SpendingEntry spent(BudgetPlace place, long value, long pending) {
		return new SpendingEntry(place, reais(value), reais(pending));
	}

	private static BudgetPlace part(UUID id) {
		return BudgetPlace.part(id);
	}

	private static Figures month(List<SpendingEntry> entries, long savedReais, MonthValues own) {
		return BudgetMonths.compute(reais(8800), PLAN, entries, reais(savedReais), own);
	}

	private static List<Long> used(Figures figures) {
		return figures.parts().stream().map(p -> p.usedCents()).toList();
	}

	@Test
	void leavesInLivreTheTotalMinusTheLimits() {
		Figures month = month(List.of(), 0, null);

		assertThat(month.totalCents()).isEqualTo(reais(8800));
		assertThat(month.parts()).extracting(p -> p.limitCents(), p -> p.usedCents(), p -> p.leftCents(), p -> p.overCents())
			.containsExactly(org.assertj.core.groups.Tuple.tuple(reais(4000), 0L, reais(4000), 0L),
				org.assertj.core.groups.Tuple.tuple(reais(2000), 0L, reais(2000), 0L),
				org.assertj.core.groups.Tuple.tuple(reais(800), 0L, reais(800), 0L));
		assertThat(month.free()).isEqualTo(new BudgetMonths.FreeStatus(reais(2000), 0, 0, reais(2000), reais(2000), 0, 0));
		assertThat(month.availableCents()).isEqualTo(reais(8000));
		assertThat(month.unplacedCents()).isZero();
	}

	@Test
	void addsUpTheEntriesOfEachPlace() {
		Figures month = month(List.of(spent(part(FIXED), 1200), spent(part(DAILY), 300), spent(BudgetPlace.FREE, 75)), 0, null);

		assertThat(used(month)).containsExactly(reais(1200), reais(300), 0L);
		assertThat(month.free().usedCents()).isEqualTo(reais(75));
	}

	@Test
	void keepsTheSpendingInNoPartOutOfEveryOtherFigure() {
		Figures nowhere = month(List.of(spent(part(FIXED), 1000), spent(null, 1000, 900)), 0, null);
		Figures plain = month(List.of(spent(part(FIXED), 1000)), 0, null);

		assertThat(nowhere.unplacedCents()).isEqualTo(reais(1000));
		assertThat(new Figures(nowhere.totalCents(), nowhere.parts(), nowhere.free(), nowhere.availableCents(),
			nowhere.availableAfterPendingCents(), 0))
			.isEqualTo(plain);
	}

	@Test
	void takesFromLivreWhatAPartSpendsPastItsLimit() {
		Figures month = month(List.of(spent(part(FIXED), 3000), spent(part(DAILY), 2300), spent(BudgetPlace.FREE, 400)), 0, null);

		assertThat(month.parts().get(1)).extracting(p -> p.usedCents(), p -> p.leftCents(), p -> p.overCents())
			.containsExactly(reais(2300), 0L, reais(300));
		// 2.000 - 400 of its own - 300 of "Dia a dia".
		assertThat(month.free()).isEqualTo(new BudgetMonths.FreeStatus(reais(2000), reais(400), 0, reais(1300), reais(1300), 0, reais(300)));
	}

	@Test
	void isNotOverWithTheLimitSpentToTheCent() {
		assertThat(month(List.of(spent(part(DAILY), 2000)), 0, null).parts().get(1))
			.extracting(p -> p.leftCents(), p -> p.overCents()).containsExactly(0L, 0L);
	}

	@Test
	void letsLivreGoNegativeWhenTheMonthPassesTheTotal() {
		Figures month = month(List.of(spent(part(FIXED), 4100), spent(part(DAILY), 2300), spent(BudgetPlace.FREE, 2500)), 0, null);

		// 2.000 - 2.500 - 100 - 300.
		assertThat(month.free()).extracting(f -> f.leftCents(), f -> f.overCents(), f -> f.coveredCents())
			.containsExactly(reais(-900), reais(900), reais(400));
		assertThat(month.availableCents()).isEqualTo(reais(-900));
	}

	@Test
	void fillsTheSavingPartWithTheReserveAndItsOwnExpensesAndNeverMarksItAsOver() {
		assertThat(month(List.of(spent(part(SAVING), 100)), 300, null).parts().get(2))
			.extracting(p -> p.usedCents(), p -> p.leftCents(), p -> p.overCents())
			.containsExactly(reais(400), reais(400), 0L);

		Figures beyond = month(List.of(spent(part(SAVING), 100)), 1500, null);
		assertThat(beyond.parts().get(2)).extracting(p -> p.usedCents(), p -> p.leftCents(), p -> p.overCents())
			.containsExactly(reais(1600), 0L, 0L);
		assertThat(beyond.free()).extracting(f -> f.coveredCents(), f -> f.leftCents()).containsExactly(0L, reais(2000));
	}

	@Test
	void ignoresWhatWentIntoTheReserveWhenNoPartIsForSaving() {
		Figures month = BudgetMonths.compute(reais(8800), PLAN.subList(0, 2), List.of(), reais(300), null);

		assertThat(used(month)).containsExactly(0L, 0L);
		assertThat(month.free().leftCents()).isEqualTo(reais(2800));
	}

	@Test
	void hasAvailableTheTotalMinusTheSavingsLimitAndTheSpending() {
		// 8.800 - 800 - (3.000 + 1.500 + 400)
		assertThat(month(List.of(spent(part(FIXED), 3000), spent(part(DAILY), 1500), spent(BudgetPlace.FREE, 400)), 0, null)
			.availableCents()).isEqualTo(reais(3100));
		// 8.800 - 800 - (3.000 + 2.300 + 400)
		assertThat(month(List.of(spent(part(FIXED), 3000), spent(part(DAILY), 2300), spent(BudgetPlace.FREE, 400)), 0, null)
			.availableCents()).isEqualTo(reais(2300));
		// 8.800 - 800 - (3.000 + 2.300 + 2.500)
		assertThat(month(List.of(spent(part(FIXED), 3000), spent(part(DAILY), 2300), spent(BudgetPlace.FREE, 2500)), 0, null)
			.availableCents()).isEqualTo(reais(200));
		// The savings limit is already set aside, so neither the deposits nor its own expenses count again.
		assertThat(month(List.of(spent(part(FIXED), 3000), spent(part(SAVING), 100)), 300, null).availableCents())
			.isEqualTo(reais(5000));
	}

	@Test
	void tellsWhatIsStillToBePaidInEachPlace() {
		Figures month = month(List.of(spent(part(FIXED), 1500, 1500), spent(part(FIXED), 200, 50), spent(part(DAILY), 100),
			spent(BudgetPlace.FREE, 80, 30)), 0, null);

		assertThat(month.parts()).extracting(p -> p.pendingCents()).containsExactly(reais(1550), 0L, 0L);
		assertThat(month.parts().get(0).usedCents()).isEqualTo(reais(150));
		assertThat(month.free()).extracting(f -> f.usedCents(), f -> f.pendingCents()).containsExactly(reais(50), reais(30));
	}

	@Test
	void usesTheValuesOfTheMonthInPlaceOfThePlanZeroIncluded() {
		Figures month = month(List.of(spent(part(FIXED), 4200)), 0,
			new MonthValues(reais(10000), Map.of(FIXED, reais(4500), DAILY, reais(2000), SAVING, 0L)));

		assertThat(month.totalCents()).isEqualTo(reais(10000));
		assertThat(month.parts()).extracting(p -> p.limitCents()).containsExactly(reais(4500), reais(2000), 0L);
		assertThat(month.parts().get(0)).extracting(p -> p.leftCents(), p -> p.overCents()).containsExactly(reais(300), 0L);
		assertThat(month.free().limitCents()).isEqualTo(reais(3500));
		// 10.000 - 0 - 4.200
		assertThat(month.availableCents()).isEqualTo(reais(5800));
	}

	@Test
	void givesNoLimitToAPartTheMonthDidNotHave() {
		Figures month = month(List.of(), 0, new MonthValues(reais(5000), Map.of(FIXED, reais(4000))));

		assertThat(month.parts()).extracting(p -> p.limitCents()).containsExactly(reais(4000), 0L, 0L);
		assertThat(month.free().limitCents()).isEqualTo(reais(1000));
	}

	@Test
	void readsAndWritesThePlaceAsText() {
		assertThat(BudgetPlace.parse("free")).isEqualTo(BudgetPlace.FREE);
		assertThat(BudgetPlace.parse(DAILY.toString())).isEqualTo(part(DAILY));
		assertThat(BudgetPlace.FREE.text()).isEqualTo("free");
		assertThat(part(DAILY).text()).isEqualTo(DAILY.toString());
	}

}
