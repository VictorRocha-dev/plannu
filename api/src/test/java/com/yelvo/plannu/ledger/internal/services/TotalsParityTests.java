package com.yelvo.plannu.ledger.internal.services;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.ledger.internal.dto.TransactionFilter;
import com.yelvo.plannu.ledger.internal.dto.TransactionTotals;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * The "lançamentos list" block of web/test/transactions.test.ts: same rows, same totals.
 */
class TotalsParityTests {

	private static final UUID CHECKING = UUID.fromString("00000000-0000-0000-0000-000000000001");
	private static final UUID SAVINGS = UUID.fromString("00000000-0000-0000-0000-000000000002");
	private static final UUID CARD = UUID.fromString("00000000-0000-0000-0000-0000000000c1");

	private static Transaction row(TransactionType type, long cents, UUID account, UUID card, UUID toAccount) {
		Transaction t = new Transaction(type, "Row", cents, LocalDate.parse("2026-12-02"));
		t.paid = true;
		t.accountId = account;
		t.cardId = card;
		t.toAccountId = toAccount;
		return t;
	}

	private final List<Transaction> month = List.of(
		row(TransactionType.INCOME, 400000, CHECKING, null, null),
		row(TransactionType.EXPENSE, -20000, CHECKING, null, null),
		row(TransactionType.EXPENSE, -82500, null, CARD, null),
		row(TransactionType.INCOME, 4900, null, CARD, null),
		row(TransactionType.ADJUSTMENT, 1, CHECKING, null, null),
		row(TransactionType.TRANSFER, 50000, SAVINGS, null, CHECKING));

	@Test
	void totalsAccountsAndCardItemsWithoutTransfers() {
		assertThat(TransactionService.totals(month, null)).isEqualTo(new TransactionTotals(404901, -102500, 0, 302401));
	}

	@Test
	void countsTransfersByDirectionInTheStatementOfOneAccount() {
		List<Transaction> transfer = List.of(month.get(5));
		assertThat(TransactionService.totals(transfer, CHECKING).total()).isEqualTo(50000);
		assertThat(TransactionService.totals(transfer, SAVINGS).total()).isEqualTo(-50000);
	}

	@Test
	void theAccountInViewIsTheOnlyAccountOfTheFilterWithoutCards() {
		TransactionFilter one = filter(List.of(CHECKING), List.of());
		assertThat(one.accountInView()).isEqualTo(CHECKING);
		assertThat(filter(List.of(CHECKING, SAVINGS), List.of()).accountInView()).isNull();
		assertThat(filter(List.of(), List.of(CARD)).accountInView()).isNull();
		assertThat(filter(List.of(CHECKING), List.of(CARD)).accountInView()).isNull();
		assertThat(one.isStatement()).isTrue();
		assertThat(filter(List.of(CHECKING), List.of(CARD)).isStatement()).isFalse();
		assertThat(filter(List.of(), List.of()).isStatement()).isFalse();
	}

	private static TransactionFilter filter(List<UUID> accounts, List<UUID> cards) {
		return new TransactionFilter(LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-31"), accounts, cards,
			List.of(), List.of(), List.of(), null);
	}

}
