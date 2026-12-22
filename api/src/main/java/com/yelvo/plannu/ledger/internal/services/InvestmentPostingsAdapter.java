package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.catalog.SystemCategories;
import com.yelvo.plannu.catalog.SystemCategory;
import com.yelvo.plannu.investments.InvestmentKind;
import com.yelvo.plannu.investments.InvestmentPostings;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import com.yelvo.plannu.ledger.internal.repositories.TransactionRepository;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Posts the money of the moves of Investimentos as transactions, and takes them back. Plays the role the investments
 * module declared in {@link InvestmentPostings}.
 */
@Component
@Transactional
class InvestmentPostingsAdapter implements InvestmentPostings {

	private final TransactionRepository transactions;
	private final SystemCategories systemCategories;

	InvestmentPostingsAdapter(TransactionRepository transactions, SystemCategories systemCategories) {
		this.transactions = transactions;
		this.systemCategories = systemCategories;
	}

	@Override
	public UUID postIncome(UUID accountId, long cents, LocalDate date, String description, UUID moveId, InvestmentKind kind) {
		Transaction t = new Transaction(TransactionType.INCOME, description, cents, date);
		t.accountId = accountId;
		return save(t, moveId, kind);
	}

	@Override
	public UUID postTransfer(UUID fromAccountId, UUID toAccountId, long cents, LocalDate date, String description, UUID moveId,
			InvestmentKind kind) {
		Transaction t = new Transaction(TransactionType.TRANSFER, description, cents, date);
		t.accountId = fromAccountId;
		t.toAccountId = toAccountId;
		return save(t, moveId, kind);
	}

	@Override
	public UUID postAdjustment(UUID accountId, long cents, LocalDate date, String description, UUID moveId, InvestmentKind kind) {
		Transaction t = new Transaction(TransactionType.ADJUSTMENT, description, cents, date);
		t.accountId = accountId;
		t.categoryId = systemCategories.idOf(cents > 0 ? SystemCategory.ADJUSTMENT_IN : SystemCategory.ADJUSTMENT_OUT);
		return save(t, moveId, kind);
	}

	private UUID save(Transaction t, UUID moveId, InvestmentKind kind) {
		t.paid = true;
		t.investmentMoveId = moveId;
		t.investmentKind = kind;
		return transactions.save(t).id;
	}

	@Override
	public void removeOfMoves(Collection<UUID> moveIds) {
		if (!moveIds.isEmpty()) {
			transactions.deleteByInvestmentMoves(moveIds);
		}
	}

	@Override
	@Transactional(readOnly = true)
	public Map<UUID, UUID> otherSides(Collection<UUID> moveIds) {
		Map<UUID, UUID> out = new HashMap<>();
		if (moveIds.isEmpty()) {
			return out;
		}
		for (Transaction t : transactions.ofInvestmentMoves(moveIds)) {
			boolean dividend = t.investmentKind == InvestmentKind.DIVIDEND;
			if (t.type != TransactionType.TRANSFER && !dividend) {
				continue;
			}
			UUID side = t.investmentKind == InvestmentKind.SELL ? t.toAccountId : t.accountId;
			if (side != null) {
				out.put(t.investmentMoveId, side);
			}
		}
		return out;
	}

}
