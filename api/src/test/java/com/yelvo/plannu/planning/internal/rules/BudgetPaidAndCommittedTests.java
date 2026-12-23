package com.yelvo.plannu.planning.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.planning.BudgetPlace;
import com.yelvo.plannu.planning.SpendingEntry;
import com.yelvo.plannu.planning.internal.dto.PartKind;
import com.yelvo.plannu.planning.internal.rules.BudgetMonths.Part;
import com.yelvo.plannu.planning.internal.rules.BudgetMonths.PartStatus;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Only what was paid is used; what is still to be paid is committed, and shown apart. */
class BudgetPaidAndCommittedTests {

	private static final UUID FIXED = new UUID(0, 1);

	@Test
	void countsOnlyThePaidSpendingAsUsedAndKeepsThePendingApart() {
		List<Part> plan = List.of(new Part(FIXED, "Fixos", "home", "5468dc", PartKind.SPENDING, 100_000));
		// As the ledger answers: R$ 500 in the part, of which R$ 300 are still to be paid.
		List<SpendingEntry> entries = List.of(new SpendingEntry(BudgetPlace.part(FIXED), 50_000, 30_000));

		PartStatus part = BudgetMonths.compute(100_000, plan, entries, 0, null).parts().getFirst();

		assertThat(part.usedCents()).as("used").isEqualTo(20_000);
		assertThat(part.pendingCents()).as("committed").isEqualTo(30_000);
		assertThat(part.leftCents()).as("left").isEqualTo(80_000);
		assertThat(part.leftAfterPendingCents()).as("left after the committed").isEqualTo(50_000);
	}

	@Test
	void takesFromLivreThePendingThatDoesNotFitInItsPart() {
		List<Part> plan = List.of(new Part(FIXED, "Fixos", "home", "5468dc", PartKind.SPENDING, 100_000));
		// R$ 900 paid and R$ 300 pending in a part of R$ 1.000; R$ 50 paid and R$ 20 pending in "Livre", of R$ 500.
		List<SpendingEntry> entries = List.of(new SpendingEntry(BudgetPlace.part(FIXED), 120_000, 30_000),
			new SpendingEntry(BudgetPlace.FREE, 7_000, 2_000));

		BudgetMonths.Figures month = BudgetMonths.compute(150_000, plan, entries, 0, null);

		assertThat(month.parts().getFirst()).extracting(p -> p.leftCents(), p -> p.leftAfterPendingCents(), p -> p.overCents())
			.containsExactly(10_000L, -20_000L, 0L);
		// Nothing was paid past a limit yet: 500 - 50. Once it is: 500 - 70 - 200.
		assertThat(month.free()).extracting(f -> f.leftCents(), f -> f.leftAfterPendingCents(), f -> f.coveredCents())
			.containsExactly(45_000L, 23_000L, 0L);
		assertThat(month.availableCents()).isEqualTo(55_000);
		assertThat(month.availableAfterPendingCents()).isEqualTo(23_000);
	}

}
