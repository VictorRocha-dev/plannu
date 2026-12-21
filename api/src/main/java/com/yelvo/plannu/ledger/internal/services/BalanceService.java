package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.accounts.AccountActivity;
import com.yelvo.plannu.accounts.AccountBalance;
import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.catalog.SystemCategories;
import com.yelvo.plannu.catalog.SystemCategory;
import com.yelvo.plannu.ledger.internal.dto.AdjustmentRequest;
import com.yelvo.plannu.ledger.internal.dto.AdjustmentResponse;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import com.yelvo.plannu.ledger.internal.repositories.TransactionRepository;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Account balances and the adjustments that fix them. Implements what the accounts module asks of the ledger.
 * A transfer leaves its source and enters its destination; a card item is on the card, not on any account.
 */
@Service
@Transactional
public class BalanceService implements AccountActivity {

	private static final String OPENING_BALANCE = "Saldo inicial";
	private static final String ADJUSTMENT = "Ajuste de saldo";

	private final TransactionRepository transactions;
	private final AccountDirectory accounts;
	private final SystemCategories systemCategories;
	private final TransactionAssembler assembler;
	private final Clock clock;

	BalanceService(TransactionRepository transactions, AccountDirectory accounts, SystemCategories systemCategories,
			TransactionAssembler assembler, Clock clock) {
		this.transactions = transactions;
		this.accounts = accounts;
		this.systemCategories = systemCategories;
		this.assembler = assembler;
		this.clock = clock;
	}

	@Override
	@Transactional(readOnly = true)
	public Map<UUID, AccountBalance> balances(Collection<UUID> accountIds, LocalDate until) {
		Map<UUID, long[]> sums = new HashMap<>();
		if (!accountIds.isEmpty()) {
			for (Object[] row : transactions.balancesOut(accountIds, until, TransactionType.TRANSFER)) {
				add(sums, row);
			}
			for (Object[] row : transactions.balancesIn(accountIds, until)) {
				add(sums, row);
			}
		}
		Map<UUID, AccountBalance> out = new HashMap<>();
		for (UUID id : accountIds) {
			long[] sum = sums.getOrDefault(id, new long[2]);
			out.put(id, new AccountBalance(sum[0], sum[1]));
		}
		return out;
	}

	@Override
	@Transactional(readOnly = true)
	public boolean hasTransactions(UUID accountId) {
		return transactions.existsByAccountIdOrToAccountId(accountId, accountId);
	}

	@Override
	public void recordOpeningBalance(UUID accountId, long cents) {
		adjust(accountId, cents, LocalDate.now(clock), OPENING_BALANCE);
	}

	/** "Ajuste de saldo": one row with the difference between the informed balance and the current one. */
	public AdjustmentResponse adjust(AdjustmentRequest request) {
		if (!accounts.accountExists(request.accountId())) {
			throw ProblemException.invalid("accountId", "Conta não encontrada.");
		}
		String description = request.description() == null || request.description().isBlank() ? ADJUSTMENT
			: request.description().trim();
		Transaction posted = adjust(request.accountId(), request.targetCents(), request.date(), description);
		return new AdjustmentResponse(posted == null ? 0 : posted.amountCents,
			posted == null ? null : assembler.assemble(posted));
	}

	private Transaction adjust(UUID accountId, long targetCents, LocalDate date, String description) {
		AccountBalance current = balances(List.of(accountId), date).get(accountId);
		long delta = targetCents - current.balanceCents();
		if (delta == 0) {
			return null;
		}
		Transaction adjustment = new Transaction(TransactionType.ADJUSTMENT, description, delta, date);
		adjustment.paid = true;
		adjustment.accountId = accountId;
		adjustment.categoryId = systemCategories.idOf(delta > 0 ? SystemCategory.ADJUSTMENT_IN : SystemCategory.ADJUSTMENT_OUT);
		return transactions.save(adjustment);
	}

	private static void add(Map<UUID, long[]> sums, Object[] row) {
		long[] sum = sums.computeIfAbsent((UUID) row[0], k -> new long[2]);
		sum[0] += ((Number) row[1]).longValue();
		sum[1] += ((Number) row[2]).longValue();
	}

}
