package com.yelvo.plannu.planning.internal.services;

import com.yelvo.plannu.planning.BudgetActivity;
import com.yelvo.plannu.planning.IncomeSummary;
import com.yelvo.plannu.planning.internal.dto.BudgetMonthRequest;
import com.yelvo.plannu.planning.internal.dto.BudgetMonthResponse;
import com.yelvo.plannu.planning.internal.dto.BudgetPlanResponse;
import com.yelvo.plannu.planning.internal.dto.BudgetRequest;
import com.yelvo.plannu.planning.internal.dto.BudgetRequest.PartRequest;
import com.yelvo.plannu.planning.internal.dto.PartKind;
import com.yelvo.plannu.planning.internal.dto.UsualIncomeResponse;
import com.yelvo.plannu.planning.internal.entities.Budget;
import com.yelvo.plannu.planning.internal.entities.BudgetMonth;
import com.yelvo.plannu.planning.internal.entities.BudgetMonthPart;
import com.yelvo.plannu.planning.internal.entities.BudgetPart;
import com.yelvo.plannu.planning.internal.repositories.BudgetMonthPartRepository;
import com.yelvo.plannu.planning.internal.repositories.BudgetMonthRepository;
import com.yelvo.plannu.planning.internal.repositories.BudgetPartRepository;
import com.yelvo.plannu.planning.internal.repositories.BudgetRepository;
import com.yelvo.plannu.planning.internal.rules.BudgetMonths;
import com.yelvo.plannu.planning.internal.rules.BudgetMonths.MonthValues;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The budget: port of saveBudget, saveBudgetMonth, deleteBudget, readBudgetMonth, lastPlaces and usualIncome of the
 * old budget.ts. The expenses it counts come from the ledger through {@link BudgetActivity}.
 */
@Service
@Transactional
public class BudgetService {

	private static final Pattern MONTH = Pattern.compile("^\\d{4}-(0[1-9]|1[0-2])$");
	private static final int NAME_MAX = 30;
	private static final int INCOME_MONTHS = 6;
	private static final long INCOME_STEP_CENTS = 10_000;
	private static final String NO_BUDGET = "Orçamento não encontrado.";
	private static final String AMOUNTS = "Informe o valor de cada parte.";

	private final BudgetRepository budgets;
	private final BudgetPartRepository parts;
	private final BudgetMonthRepository months;
	private final BudgetMonthPartRepository monthParts;
	private final BudgetActivity activity;
	private final Clock clock;

	BudgetService(BudgetRepository budgets, BudgetPartRepository parts, BudgetMonthRepository months,
			BudgetMonthPartRepository monthParts, BudgetActivity activity, Clock clock) {
		this.budgets = budgets;
		this.parts = parts;
		this.months = months;
		this.monthParts = monthParts;
		this.activity = activity;
		this.clock = clock;
	}

	// ---- reads

	@Transactional(readOnly = true)
	public BudgetPlanResponse plan() {
		Budget budget = budgets.findFirstBy().orElseThrow(() -> ProblemException.notFound(NO_BUDGET));
		return BudgetPlanResponse.from(budget, parts.findAllByOrderByPositionAscIdAsc());
	}

	@Transactional(readOnly = true)
	public BudgetMonthResponse month(String monthText) {
		YearMonth month = parseMonth(monthText);
		Budget budget = budgets.findFirstBy().orElseThrow(() -> ProblemException.notFound(NO_BUDGET));
		List<BudgetPart> planParts = parts.findAllByOrderByPositionAscIdAsc();
		MonthValues own = ownValues(month);
		BudgetMonths.Figures figures = BudgetMonths.compute(budget.totalCents, planParts.stream().map(BudgetService::toPart).toList(),
			activity.spending(month.atDay(1), month.atEndOfMonth()), activity.saved(month.atDay(1), month.atEndOfMonth()), own);
		return BudgetMonthResponse.of(month.toString(), own != null, BudgetPlanResponse.from(budget, planParts), figures);
	}

	/** The place of the newest placed expense of each category, to start the next one from it. */
	@Transactional(readOnly = true)
	public Map<UUID, String> lastPlaces() {
		Map<UUID, String> places = new LinkedHashMap<>();
		activity.lastPlaces().forEach((category, place) -> places.put(category, place.text()));
		return places;
	}

	/** A help for who already has history, from the last full months with income. Empty for who is starting. */
	@Transactional(readOnly = true)
	public Optional<UsualIncomeResponse> usualIncome() {
		YearMonth now = YearMonth.now(clock);
		IncomeSummary income = activity.income(now.minusMonths(INCOME_MONTHS).atDay(1), now.minusMonths(1).atEndOfMonth());
		long average = income.cents() / Math.max(1, income.months()) / INCOME_STEP_CENTS * INCOME_STEP_CENTS;
		return average > 0 ? Optional.of(new UsualIncomeResponse(average, income.months())) : Optional.empty();
	}

	// ---- the plan

	/** Creates the budget, or replaces its plan: the closed months keep the values they had. */
	public BudgetPlanResponse save(BudgetRequest in) {
		validate(in);
		YearMonth now = YearMonth.now(clock);
		long total = in.totalCents();
		// Locked when it exists: concurrent saves take turns, and the second finds the months the first one wrote.
		Optional<Budget> existing = budgets.lockFirst();
		if (existing.isEmpty()) {
			// Before reading anything else: a concurrent first save waits here and then sees the other one's parts.
			budgets.insertIfAbsent(total, now.toString());
		}
		List<BudgetPart> before = parts.findAllByOrderByPositionAscIdAsc();
		Map<UUID, BudgetPart> known = new HashMap<>();
		before.forEach(part -> known.put(part.id, part));
		for (int i = 0; i < in.parts().size(); i++) {
			UUID id = in.parts().get(i).id();
			if (id != null && !known.containsKey(id)) {
				throw ProblemException.invalid("parts[" + i + "].id", "Parte não encontrada.");
			}
		}

		if (existing.isPresent() && !sameValues(existing.get(), before, in)) {
			keepPastMonths(existing.get(), before, now);
			// The current and the next months follow the new plan.
			months.deleteFrom(now.toString());
		}
		Budget budget = existing.orElseGet(() -> budgets.lockFirst().orElseThrow());
		budget.totalCents = total;

		Set<UUID> kept = new HashSet<>();
		for (PartRequest part : in.parts()) {
			if (part.id() != null) {
				kept.add(part.id());
			}
		}
		for (BudgetPart gone : before) {
			if (!kept.contains(gone.id)) {
				// Its expenses stay, in no part.
				activity.clearPart(gone.id);
				parts.delete(gone);
			}
		}
		for (int position = 0; position < in.parts().size(); position++) {
			PartRequest part = in.parts().get(position);
			String name = part.name().trim();
			if (part.id() == null) {
				parts.save(new BudgetPart(name, part.icon(), part.color(), part.kind(), part.amountCents(), position));
				continue;
			}
			BudgetPart entity = known.get(part.id());
			entity.name = name;
			entity.icon = part.icon();
			entity.color = part.color();
			entity.kind = part.kind();
			entity.amountCents = part.amountCents();
			entity.position = position;
		}
		return BudgetPlanResponse.from(budget, parts.findAllByOrderByPositionAscIdAsc());
	}

	/** Deletes the budget and the choices made for it. The expenses stay, in no part. */
	public void delete() {
		activity.clearAll();
		monthParts.deleteAllInBatch();
		months.deleteAllInBatch();
		parts.deleteAllInBatch();
		budgets.deleteAllInBatch();
	}

	// ---- one month

	/** Values for one month only. */
	public BudgetMonthResponse saveMonth(String monthText, BudgetMonthRequest in) {
		YearMonth month = parseMonth(monthText);
		Budget budget = requireBudgetToChange();
		long total = in.totalCents();
		if (!isCents(total) || total == 0) {
			throw ProblemException.invalid("totalCents", "Informe o valor deste mês.");
		}
		Map<UUID, Long> amounts = new LinkedHashMap<>();
		for (BudgetPart part : parts.findAllByOrderByPositionAscIdAsc()) {
			amounts.put(part.id, in.amounts().getOrDefault(part.id, part.amountCents));
		}
		checkAmounts(total, amounts.values(), "amounts");
		writeMonth(month.toString(), total, amounts);
		return month(month.toString());
	}

	/** Goes back to the plan in that month. */
	public void resetMonth(String monthText) {
		YearMonth month = parseMonth(monthText);
		requireBudgetToChange();
		months.findByMonth(month.toString()).ifPresent(months::delete);
	}

	// ---- helpers

	private Budget requireBudgetToChange() {
		return budgets.lockFirst().orElseThrow(() -> ProblemException.invalid("Crie o orçamento primeiro."));
	}

	private MonthValues ownValues(YearMonth month) {
		return months.findByMonth(month.toString()).map(own -> {
			Map<UUID, Long> amounts = new HashMap<>();
			monthParts.findByMonth(own.month).forEach(part -> amounts.put(part.id.partId(), part.amountCents));
			return new MonthValues(own.totalCents, amounts);
		}).orElse(null);
	}

	/** Closed months keep the values they had, so a new plan does not rewrite them. */
	private void keepPastMonths(Budget budget, List<BudgetPart> plan, YearMonth now) {
		Map<UUID, Long> amounts = new LinkedHashMap<>();
		plan.forEach(part -> amounts.put(part.id, part.amountCents));
		for (YearMonth month = YearMonth.parse(budget.sinceMonth); month.isBefore(now); month = month.plusMonths(1)) {
			if (!months.existsByMonth(month.toString())) {
				writeMonth(month.toString(), budget.totalCents, amounts);
			}
		}
	}

	private void writeMonth(String month, long total, Map<UUID, Long> amounts) {
		BudgetMonth row = months.findByMonth(month).orElseGet(() -> new BudgetMonth(month, total));
		row.totalCents = total;
		months.save(row);
		monthParts.deleteByMonth(month);
		monthParts.saveAll(amounts.entrySet().stream()
			.map(amount -> new BudgetMonthPart(amount.getKey(), month, amount.getValue())).toList());
	}

	private static boolean sameValues(Budget budget, List<BudgetPart> before, BudgetRequest in) {
		return budget.totalCents == in.totalCents() && before.size() == in.parts().size()
			&& in.parts().stream().allMatch(p -> before.stream()
				.anyMatch(b -> b.id.equals(p.id()) && b.amountCents == p.amountCents()));
	}

	private static BudgetMonths.Part toPart(BudgetPart part) {
		return new BudgetMonths.Part(part.id, part.name, part.icon, part.color, part.kind, part.amountCents);
	}

	private static YearMonth parseMonth(String text) {
		if (text == null || !MONTH.matcher(text).matches()) {
			throw ProblemException.invalid("month", "Mês inválido.");
		}
		return YearMonth.parse(text);
	}

	private static boolean isCents(long value) {
		return value >= 0;
	}

	private static void checkAmounts(long total, Iterable<Long> amounts, String field) {
		long sum = 0;
		for (long amount : amounts) {
			if (!isCents(amount)) {
				throw ProblemException.invalid(field, AMOUNTS);
			}
			sum += amount;
		}
		if (sum > total) {
			throw ProblemException.invalid(field, "As partes somam mais do que o valor do mês.");
		}
	}

	private static void validate(BudgetRequest in) {
		if (!isCents(in.totalCents()) || in.totalCents() == 0) {
			throw ProblemException.invalid("totalCents", "Informe o valor que você quer organizar.");
		}
		List<PartRequest> list = in.parts();
		if (list.isEmpty()) {
			throw ProblemException.invalid("parts", "Crie pelo menos uma parte.");
		}
		List<String> names = list.stream().map(p -> p.name().trim().toLowerCase(Locale.ROOT)).toList();
		if (names.stream().anyMatch(String::isEmpty)) {
			throw ProblemException.invalid("parts", "Dê um nome para cada parte.");
		}
		if (names.stream().anyMatch(n -> n.length() > NAME_MAX)) {
			throw ProblemException.invalid("parts", "Use nomes de até 30 letras.");
		}
		if (names.contains("livre")) {
			throw ProblemException.invalid("parts", "“Livre” já é o nome do que sobra. Escolha outro.");
		}
		if (new HashSet<>(names).size() < names.size()) {
			throw ProblemException.invalid("parts", "Duas partes estão com o mesmo nome.");
		}
		if (list.stream().anyMatch(p -> !BudgetMonths.PART_COLORS.contains(p.color()))) {
			throw ProblemException.invalid("parts", "Cor inválida.");
		}
		if (list.stream().filter(p -> p.kind() == PartKind.SAVING).count() > 1) {
			throw ProblemException.invalid("parts", "Só uma parte pode ser para guardar.");
		}
		if (list.stream().anyMatch(p -> p.amountCents() == 0)) {
			throw ProblemException.invalid("parts", AMOUNTS);
		}
		checkAmounts(in.totalCents(), list.stream().map(PartRequest::amountCents).toList(), "parts");
	}

}
