package com.yelvo.plannu.planning.internal.rules;

import com.yelvo.plannu.planning.BudgetPlace;
import com.yelvo.plannu.planning.SpendingEntry;
import com.yelvo.plannu.planning.internal.dto.PartKind;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The budget of one month: an amount split into parts. Each expense counts in the part chosen for it, and what no
 * part takes is "Livre". Port of budgetMonth in web/src/domain/budget.ts. Money in cents.
 */
public final class BudgetMonths {

	/**
	 * Told apart by color-blind people when side by side in this order, and readable on the light and the dark
	 * surfaces. "Livre" has none: it is neutral.
	 */
	public static final List<String> PART_COLORS = List.of("5468dc", "e8632c", "2488bd", "c2417f", "b97d0c", "8457d1", "d0445c");

	private BudgetMonths() {
	}

	/** A part of the plan. */
	public record Part(UUID id, String name, String icon, String color, PartKind kind, long amountCents) {
	}

	/** Values of one month that differ from the plan; a part missing from {@code amounts} has no limit that month. */
	public record MonthValues(long totalCents, Map<UUID, Long> amounts) {
	}

	/**
	 * What one part of the month looks like.
	 *
	 * @param pendingCents the share of {@code usedCents} still to be paid this month
	 * @param leftCents never negative in a part
	 * @param overCents how much the spending passed the limit; 0 for savings, where more is better
	 */
	public record PartStatus(UUID id, String name, String icon, String color, PartKind kind, long limitCents,
			long usedCents, long pendingCents, long leftCents, long overCents) {
	}

	/**
	 * "Livre": what the parts do not take.
	 *
	 * @param leftCents can be negative: the month went past the total
	 * @param coveredCents what the other parts took from it by going past their limits
	 */
	public record FreeStatus(long limitCents, long usedCents, long pendingCents, long leftCents, long overCents,
			long coveredCents) {
	}

	/**
	 * @param availableCents the total minus the savings part and everything that counts
	 * @param unplacedCents spending of the month in no part
	 */
	public record Figures(long totalCents, List<PartStatus> parts, FreeStatus free, long availableCents,
			long unplacedCents) {
	}

	private record Used(long cents, long pending) {
	}

	/**
	 * @param entries the spending of the month by place
	 * @param savedCents what went into the reserve in the month, which fills the part for saving
	 * @param own the values the month has of its own, or null to follow the plan
	 */
	public static Figures compute(long planTotalCents, List<Part> plan, List<SpendingEntry> entries, long savedCents,
			MonthValues own) {
		Map<BudgetPlace, Used> used = new HashMap<>();
		for (SpendingEntry entry : entries) {
			Used sum = used.getOrDefault(entry.place(), new Used(0, 0));
			used.put(entry.place(), new Used(sum.cents() + entry.cents(), sum.pending() + entry.pendingCents()));
		}
		long total = own != null ? own.totalCents() : planTotalCents;
		List<PartStatus> parts = plan.stream().map(part -> {
			// A part created later was not in a month that has its own values.
			long limit = own != null ? own.amounts().getOrDefault(part.id(), 0L) : part.amountCents();
			Used sum = used.getOrDefault(BudgetPlace.part(part.id()), new Used(0, 0));
			boolean saving = part.kind() == PartKind.SAVING;
			long cents = sum.cents() + (saving ? savedCents : 0);
			return new PartStatus(part.id(), part.name(), part.icon(), part.color(), part.kind(), limit, cents,
				sum.pending(), Math.max(0, limit - cents), saving ? 0 : Math.max(0, cents - limit));
		}).toList();
		long covered = parts.stream().mapToLong(PartStatus::overCents).sum();
		Used free = used.getOrDefault(BudgetPlace.FREE, new Used(0, 0));
		long limit = total - parts.stream().mapToLong(PartStatus::limitCents).sum();
		long left = limit - free.cents() - covered;
		long partsLeft = parts.stream().filter(p -> p.kind() != PartKind.SAVING).mapToLong(PartStatus::leftCents).sum();
		return new Figures(total, parts,
			new FreeStatus(limit, free.cents(), free.pending(), left, Math.max(0, -left), covered),
			left + partsLeft, used.getOrDefault(null, new Used(0, 0)).cents());
	}

}
