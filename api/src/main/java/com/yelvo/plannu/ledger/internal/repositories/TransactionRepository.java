package com.yelvo.plannu.ledger.internal.repositories;

import com.yelvo.plannu.ledger.internal.dto.SeriesKind;
import com.yelvo.plannu.ledger.internal.entities.BudgetRule;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import com.yelvo.plannu.planning.ReserveKind;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TransactionRepository extends JpaRepository<Transaction, UUID>, JpaSpecificationExecutor<Transaction> {

	/**
	 * The effect of a transaction on a set of accounts together (:ids): what leaves or sits on them, and what a
	 * transfer brings in. A move between two of them cancels out.
	 */
	String DELTA = "(case when t.accountId in :ids then (case when t.type = :transfer then -t.amountCents else t.amountCents end) else 0 end"
		+ " + case when t.type = :transfer and t.toAccountId in :ids then t.amountCents else 0 end)";

	/** Paid transactions that touch the accounts (:ids). */
	String TOUCHES = "t.paid = true and (t.accountId in :ids or t.toAccountId in :ids)";

	List<Transaction> findBySeriesId(UUID seriesId);

	/** One row: how many transactions there are and the date of the oldest (null when there are none). */
	@Query("select count(t), min(t.date) from Transaction t")
	List<Object[]> countAndOldest();

	@Query("""
		select t from Transaction t
		where t.seriesId = :series
		and (t.installmentNumber >= :number or (t.installmentNumber is null and t.date >= :date))
		""")
	List<Transaction> findSeriesFrom(@Param("series") UUID series, @Param("number") int number, @Param("date") LocalDate date);

	/** Ids of a series in the order of its occurrences. */
	@Query("select t.id from Transaction t where t.seriesId = :series order by coalesce(t.installmentNumber, 0), t.date, t.id")
	List<UUID> seriesIds(@Param("series") UUID series);

	List<Transaction> findByCardIdAndInvoiceMonth(UUID cardId, String invoiceMonth);

	boolean existsByAccountIdOrToAccountId(UUID accountId, UUID toAccountId);

	/** Rows: invoice month, what the purchases add up to (negative), what was paid (positive). */
	@Query("""
		select t.invoiceMonth,
		       coalesce(sum(case when t.type <> :payment then t.amountCents end), 0),
		       coalesce(-sum(case when t.type = :payment and t.paid = true then t.amountCents end), 0)
		from Transaction t
		where t.cardId = :card and t.invoiceMonth is not null
		group by t.invoiceMonth order by t.invoiceMonth
		""")
	List<Object[]> invoiceTotals(@Param("card") UUID card, @Param("payment") TransactionType payment);

	/** Rows: card, invoice month, purchases (negative), paid (positive); the same figures as {@link #invoiceTotals} for several cards. */
	@Query("""
		select t.cardId, t.invoiceMonth,
		       coalesce(sum(case when t.type <> :payment then t.amountCents end), 0),
		       coalesce(-sum(case when t.type = :payment and t.paid = true then t.amountCents end), 0)
		from Transaction t
		where t.cardId in :cards and t.invoiceMonth is not null
		group by t.cardId, t.invoiceMonth order by t.cardId, t.invoiceMonth
		""")
	List<Object[]> invoiceTotalsOfCards(@Param("cards") Collection<UUID> cards, @Param("payment") TransactionType payment);

	/** Rows: card, invoice month, what is owed on it (positive), fixed charges left out; what is owed on invoices after the current one is the sum of the later months. */
	@Query("""
		select t.cardId, t.invoiceMonth, coalesce(-sum(t.amountCents), 0)
		from Transaction t
		where t.cardId in :cards and t.invoiceMonth is not null and t.type <> :payment
		and (t.seriesKind is null or t.seriesKind <> :fixed)
		group by t.cardId, t.invoiceMonth
		""")
	List<Object[]> owedByInvoiceOfCards(@Param("cards") Collection<UUID> cards, @Param("payment") TransactionType payment,
			@Param("fixed") SeriesKind fixed);

	/** Rows: account, balance, forecast; the effect of the rows that leave (or sit on) the account. */
	@Query("""
		select t.accountId,
		       coalesce(sum(case when t.paid = true then (case when t.type = :transfer then -t.amountCents else t.amountCents end) else 0 end), 0),
		       coalesce(sum(case when t.paid = true or t.date <= :until then (case when t.type = :transfer then -t.amountCents else t.amountCents end) else 0 end), 0)
		from Transaction t where t.accountId in :ids group by t.accountId
		""")
	List<Object[]> balancesOut(@Param("ids") Collection<UUID> ids, @Param("until") LocalDate until,
			@Param("transfer") TransactionType transfer);

	/** Rows: account, balance, forecast; the effect of the transfers that arrive. */
	@Query("""
		select t.toAccountId,
		       coalesce(sum(case when t.paid = true then t.amountCents else 0 end), 0),
		       coalesce(sum(case when t.paid = true or t.date <= :until then t.amountCents else 0 end), 0)
		from Transaction t where t.toAccountId in :ids group by t.toAccountId
		""")
	List<Object[]> balancesIn(@Param("ids") Collection<UUID> ids, @Param("until") LocalDate until);

	@Query("select t.categoryId, count(t) from Transaction t where t.categoryId in :ids group by t.categoryId")
	List<Object[]> countByCategory(@Param("ids") Collection<UUID> ids);

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("update Transaction t set t.categoryId = :to where t.categoryId = :from")
	void reassignCategory(@Param("from") UUID from, @Param("to") UUID to);

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("update Transaction t set t.paid = :paid where t.id in :ids and t.cardId is null and t.investmentMoveId is null")
	void setPaidOnAccountRows(@Param("ids") Collection<UUID> ids, @Param("paid") boolean paid);

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("update Transaction t set t.categoryId = :category where t.id in :ids and t.type in :types")
	void setCategory(@Param("ids") Collection<UUID> ids, @Param("category") UUID category,
			@Param("types") Collection<TransactionType> types);

	// ---- budget

	/** Rows: rule, part, spending (positive, pending included), spending still to be paid; one per place. */
	@Query("""
		select t.budgetRule, t.budgetPartId, -sum(t.amountCents), -sum(case when t.paid = false then t.amountCents else 0 end)
		from Transaction t
		where t.type = :expense and t.reserveKind is null and t.date between :from and :to
		group by t.budgetRule, t.budgetPartId
		""")
	List<Object[]> spendingByPlace(@Param("from") LocalDate from, @Param("to") LocalDate to,
			@Param("expense") TransactionType expense);

	@Query("select t from Transaction t where t.type = :expense and t.reserveKind is null and t.date between :from and :to")
	List<Transaction> spendingRows(@Param("from") LocalDate from, @Param("to") LocalDate to,
			@Param("expense") TransactionType expense);

	/** What went into the reserve: paid transfers from outside its accounts, and deposits from outside the app. */
	String SAVED = """
		t.paid = true and t.date between :from and :to
		and ((t.type = :transfer and t.toAccountId in :reserve and t.accountId not in :reserve)
		  or (t.type = :income and t.reserveKind = :deposit))
		""";

	@Query("select coalesce(sum(t.amountCents), 0) from Transaction t where " + SAVED)
	long saved(@Param("from") LocalDate from, @Param("to") LocalDate to, @Param("reserve") Collection<UUID> reserve,
			@Param("transfer") TransactionType transfer, @Param("income") TransactionType income,
			@Param("deposit") ReserveKind deposit);

	@Query("select t from Transaction t where " + SAVED)
	List<Transaction> savedRows(@Param("from") LocalDate from, @Param("to") LocalDate to,
			@Param("reserve") Collection<UUID> reserve, @Param("transfer") TransactionType transfer,
			@Param("income") TransactionType income, @Param("deposit") ReserveKind deposit);

	/** Rows: date, amount of the paid income (a refund on a card and the deposits of the reserve are not income). */
	@Query("""
		select t.date, t.amountCents from Transaction t
		where t.type = :income and t.reserveKind is null and t.cardId is null and t.paid = true
		and t.date between :from and :to
		""")
	List<Object[]> incomeRows(@Param("from") LocalDate from, @Param("to") LocalDate to,
			@Param("income") TransactionType income);

	/** Rows: category, rule, part of the newest placed expense of each category. */
	@Query(value = """
		select distinct on (category_id) category_id, budget_rule, budget_part_id
		from transactions
		where budget_rule is not null and category_id is not null
		order by category_id, created_at desc, id desc
		""", nativeQuery = true)
	List<Object[]> lastBudgetPlaces();

	@Modifying(flushAutomatically = true)
	@Query("update Transaction t set t.budgetRule = null, t.budgetPartId = null where t.budgetPartId = :part")
	void clearBudgetPart(@Param("part") UUID part);

	@Modifying(flushAutomatically = true)
	@Query("update Transaction t set t.budgetRule = null, t.budgetPartId = null where t.budgetRule is not null")
	void clearBudget();

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("update Transaction t set t.budgetRule = :rule, t.budgetPartId = :part where t.id in :ids and t.type = :expense")
	void setBudget(@Param("ids") Collection<UUID> ids, @Param("rule") BudgetRule rule, @Param("part") UUID part,
			@Param("expense") TransactionType expense);

	// ---- accounts taken together (the reserve, the daily balance)

	/** The balance the accounts together had at the end of {@code date}. */
	@Query("select coalesce(sum(" + DELTA + "), 0) from Transaction t where " + TOUCHES + " and t.date <= :date")
	long deltaThrough(@Param("ids") Collection<UUID> ids, @Param("transfer") TransactionType transfer,
			@Param("date") LocalDate date);

	/** Rows: day, what changed in the accounts together that day; up to {@code through}. */
	@Query("select t.date, sum(" + DELTA + ") from Transaction t where " + TOUCHES + " and t.date <= :through group by t.date")
	List<Object[]> deltaByDayThrough(@Param("ids") Collection<UUID> ids, @Param("transfer") TransactionType transfer,
			@Param("through") LocalDate through);

	/** Money in and out of the accounts (moves between two of them cancel out and are left out), newest first. */
	@Query("select t from Transaction t where " + TOUCHES
		+ " and not (t.type = :transfer and t.accountId in :ids and t.toAccountId in :ids)"
		+ " order by t.date desc, t.createdAt desc, t.id desc")
	List<Transaction> movementsOf(@Param("ids") Collection<UUID> ids, @Param("transfer") TransactionType transfer,
			Pageable page);

	@Query("select t from Transaction t where t.investmentMoveId in :moves")
	List<Transaction> ofInvestmentMoves(@Param("moves") Collection<UUID> moves);

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from Transaction t where t.investmentMoveId in :moves")
	void deleteByInvestmentMoves(@Param("moves") Collection<UUID> moves);

	@Query("select t from Transaction t where t.id in :ids")
	List<Transaction> ofIds(@Param("ids") Collection<UUID> ids);

	/** Transactions of an account (as origin or destination) with a date or purchase date in the window. */
	@Query("""
		select t from Transaction t where (t.accountId = :account or t.toAccountId = :account)
		and ((t.date between :from and :to) or (t.purchaseDate between :from and :to))
		""")
	List<Transaction> ofAccountNear(@Param("account") UUID account, @Param("from") LocalDate from, @Param("to") LocalDate to);

	@Query("select t from Transaction t where (t.accountId = :account or t.toAccountId = :account) and t.importKey in :keys")
	List<Transaction> ofAccountWithKeys(@Param("account") UUID account, @Param("keys") Collection<String> keys);

	/** Which of these import keys the account already has. */
	@Query("select t.importKey from Transaction t where (t.accountId = :account or t.toAccountId = :account) and t.importKey in :keys")
	List<String> importedKeysOfAccount(@Param("account") UUID account, @Param("keys") Collection<String> keys);

	/** Which of these import keys the card already has. */
	@Query("select t.importKey from Transaction t where t.cardId = :card and t.importKey in :keys")
	List<String> importedKeysOfCard(@Param("card") UUID card, @Param("keys") Collection<String> keys);

	@Query("""
		select t from Transaction t where t.cardId = :card
		and ((t.date between :from and :to) or (t.purchaseDate between :from and :to))
		""")
	List<Transaction> ofCardNear(@Param("card") UUID card, @Param("from") LocalDate from, @Param("to") LocalDate to);

	@Query("select t from Transaction t where t.cardId = :card and t.importKey in :keys")
	List<Transaction> ofCardWithKeys(@Param("card") UUID card, @Param("keys") Collection<String> keys);

	/** description, amount and category of the newest categorized income and expenses. */
	@Query("""
		select t.description, t.amountCents, t.categoryId from Transaction t
		where t.categoryId is not null and t.type in (com.yelvo.plannu.ledger.internal.entities.TransactionType.EXPENSE,
			com.yelvo.plannu.ledger.internal.entities.TransactionType.INCOME)
		order by t.date desc, t.id desc
		""")
	List<Object[]> categorizedHistory(Pageable page);

	@Query("select t from Transaction t where t.importBatchId = :batch")
	List<Transaction> ofImport(@Param("batch") UUID batch);

	@Query("""
		select t.importBatchId, count(t), coalesce(sum(case when t.amountCents > 0 then t.amountCents else 0 end), 0),
			coalesce(sum(case when t.amountCents < 0 then t.amountCents else 0 end), 0), min(t.date), max(t.date)
		from Transaction t where t.importBatchId in :batches group by t.importBatchId
		""")
	List<Object[]> importTotals(@Param("batches") Collection<UUID> batches);

}
