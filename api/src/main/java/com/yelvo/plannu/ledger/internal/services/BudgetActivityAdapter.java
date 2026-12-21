package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.ledger.internal.entities.BudgetRule;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import com.yelvo.plannu.ledger.internal.repositories.TransactionRepository;
import com.yelvo.plannu.planning.BudgetActivity;
import com.yelvo.plannu.planning.BudgetPlace;
import com.yelvo.plannu.planning.IncomeSummary;
import com.yelvo.plannu.planning.ReserveAccountLookup;
import com.yelvo.plannu.planning.ReserveKind;
import com.yelvo.plannu.planning.SpendingEntry;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Answers what the planning module asks about the transactions to show the budget. Depends on the repository and on
 * a lookup only, so the planning services that call it do not form a cycle with the services of this module.
 */
@Component
@Transactional
class BudgetActivityAdapter implements BudgetActivity {

	/** A set that matches nothing, for the queries that cannot take an empty list. */
	private static final Set<UUID> NONE = Set.of(new UUID(0, 0));

	private final TransactionRepository transactions;
	private final ReserveAccountLookup reserve;

	BudgetActivityAdapter(TransactionRepository transactions, ReserveAccountLookup reserve) {
		this.transactions = transactions;
		this.reserve = reserve;
	}

	@Override
	@Transactional(readOnly = true)
	public List<SpendingEntry> spending(LocalDate from, LocalDate to) {
		List<SpendingEntry> entries = new ArrayList<>();
		for (Object[] row : transactions.spendingByPlace(from, to, TransactionType.EXPENSE)) {
			entries.add(new SpendingEntry(place((BudgetRule) row[0], (UUID) row[1]), ((Number) row[2]).longValue(),
				((Number) row[3]).longValue()));
		}
		return entries;
	}

	@Override
	@Transactional(readOnly = true)
	public long saved(LocalDate from, LocalDate to) {
		return transactions.saved(from, to, reserveAccounts(), TransactionType.TRANSFER, TransactionType.INCOME,
			ReserveKind.DEPOSIT);
	}

	@Override
	@Transactional(readOnly = true)
	public IncomeSummary income(LocalDate from, LocalDate to) {
		long cents = 0;
		Set<YearMonth> months = new HashSet<>();
		for (Object[] row : transactions.incomeRows(from, to, TransactionType.INCOME)) {
			months.add(YearMonth.from((LocalDate) row[0]));
			cents += ((Number) row[1]).longValue();
		}
		return new IncomeSummary(cents, months.size());
	}

	@Override
	@Transactional(readOnly = true)
	public Map<UUID, BudgetPlace> lastPlaces() {
		Map<UUID, BudgetPlace> places = new LinkedHashMap<>();
		for (Object[] row : transactions.lastBudgetPlaces()) {
			places.put((UUID) row[0], place(BudgetRule.valueOf((String) row[1]), (UUID) row[2]));
		}
		return places;
	}

	@Override
	public void clearPart(UUID partId) {
		transactions.clearBudgetPart(partId);
	}

	@Override
	public void clearAll() {
		transactions.clearBudget();
	}

	/** The accounts linked to the reserve; a placeholder that matches nothing when there are none. */
	Collection<UUID> reserveAccounts() {
		Set<UUID> ids = reserve.accountIds();
		return ids.isEmpty() ? NONE : ids;
	}

	static BudgetPlace place(BudgetRule rule, UUID partId) {
		return rule == null ? null : rule == BudgetRule.FREE ? BudgetPlace.FREE : BudgetPlace.part(partId);
	}

}
