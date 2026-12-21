package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.catalog.SystemCategories;
import com.yelvo.plannu.catalog.SystemCategory;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import com.yelvo.plannu.ledger.internal.repositories.TransactionRepository;
import com.yelvo.plannu.planning.DailyChange;
import com.yelvo.plannu.planning.ReserveActivity;
import com.yelvo.plannu.planning.ReserveKind;
import com.yelvo.plannu.planning.ReserveMove;
import com.yelvo.plannu.planning.ReserveMovementRow;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Answers what the planning module asks about the transactions to run the emergency reserve, and posts its moves.
 */
@Component
@Transactional
class ReserveActivityAdapter implements ReserveActivity {

	private static final LocalDate FOREVER = LocalDate.of(9999, 12, 31);
	private static final String DEPOSIT = "Guardado na reserva";
	private static final String WITHDRAWAL = "Resgate da reserva";
	private static final String YIELD = "Rendimento da reserva";

	private final TransactionRepository transactions;
	private final SystemCategories systemCategories;

	ReserveActivityAdapter(TransactionRepository transactions, SystemCategories systemCategories) {
		this.transactions = transactions;
		this.systemCategories = systemCategories;
	}

	@Override
	@Transactional(readOnly = true)
	public long balanceThrough(Collection<UUID> accountIds, LocalDate date) {
		return accountIds.isEmpty() ? 0 : transactions.deltaThrough(accountIds, TransactionType.TRANSFER, date);
	}

	@Override
	@Transactional(readOnly = true)
	public List<DailyChange> changes(Collection<UUID> accountIds, LocalDate after, LocalDate through) {
		return allThrough(accountIds, through).stream().filter(change -> change.date().isAfter(after)).toList();
	}

	@Override
	@Transactional(readOnly = true)
	public List<DailyChange> allChanges(Collection<UUID> accountIds) {
		return allThrough(accountIds, FOREVER);
	}

	@Override
	@Transactional(readOnly = true)
	public List<ReserveMovementRow> movements(Collection<UUID> accountIds, int limit) {
		if (accountIds.isEmpty()) {
			return List.of();
		}
		Set<UUID> ids = Set.copyOf(accountIds);
		// The newest row ends with everything in the accounts; each older one with what the newer ones did not take.
		long balance = transactions.deltaThrough(ids, TransactionType.TRANSFER, FOREVER);
		List<ReserveMovementRow> rows = new ArrayList<>();
		for (Transaction t : transactions.movementsOf(ids, TransactionType.TRANSFER, PageRequest.of(0, limit))) {
			long cents = delta(t, ids);
			UUID other = t.type == TransactionType.TRANSFER ? (t.accountId != null && ids.contains(t.accountId) ? t.toAccountId : t.accountId) : null;
			rows.add(new ReserveMovementRow(t.id, t.date, t.description, t.type.name(), t.reserveKind, t.reserveReason,
				t.notes, other, cents, balance));
			balance -= cents;
		}
		return rows;
	}

	@Override
	public UUID post(ReserveMove move) {
		boolean deposit = move.kind() == ReserveKind.DEPOSIT;
		String description = deposit ? DEPOSIT : WITHDRAWAL;
		Transaction t;
		if (move.otherAccountId() == null) {
			t = new Transaction(deposit ? TransactionType.INCOME : TransactionType.EXPENSE, description,
				deposit ? move.cents() : -move.cents(), move.date());
			t.accountId = move.accountId();
		}
		else {
			t = new Transaction(TransactionType.TRANSFER, description, move.cents(), move.date());
			t.accountId = deposit ? move.otherAccountId() : move.accountId();
			t.toAccountId = deposit ? move.accountId() : move.otherAccountId();
		}
		t.paid = true;
		t.notes = move.notes();
		t.reserveKind = move.kind();
		t.reserveReason = move.reason();
		return transactions.save(t).id;
	}

	@Override
	public void postYield(UUID accountId, long cents, LocalDate date) {
		Transaction t = new Transaction(TransactionType.ADJUSTMENT, YIELD, cents, date);
		t.paid = true;
		t.accountId = accountId;
		t.categoryId = systemCategories.idOf(SystemCategory.ADJUSTMENT_IN);
		t.reserveKind = ReserveKind.YIELD;
		transactions.save(t);
	}

	private List<DailyChange> allThrough(Collection<UUID> accountIds, LocalDate through) {
		if (accountIds.isEmpty()) {
			return List.of();
		}
		return transactions.deltaByDayThrough(accountIds, TransactionType.TRANSFER, through).stream()
			.map(row -> new DailyChange((LocalDate) row[0], ((Number) row[1]).longValue()))
			.sorted((a, b) -> a.date().compareTo(b.date())).toList();
	}

	/** What a transaction did to the accounts together; a move between two of them cancels out. */
	private static long delta(Transaction t, Set<UUID> ids) {
		long cents = 0;
		if (t.accountId != null && ids.contains(t.accountId)) {
			cents += t.type == TransactionType.TRANSFER ? -t.amountCents : t.amountCents;
		}
		if (t.type == TransactionType.TRANSFER && t.toAccountId != null && ids.contains(t.toAccountId)) {
			cents += t.amountCents;
		}
		return cents;
	}

}
