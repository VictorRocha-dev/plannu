package com.yelvo.plannu.ledger.internal.repositories;

import com.yelvo.plannu.ledger.internal.dto.SeriesKind;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TransactionRepository extends JpaRepository<Transaction, UUID>, JpaSpecificationExecutor<Transaction> {

	List<Transaction> findBySeriesId(UUID seriesId);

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

	/** What is owed on invoices after the current one: future installments (fixed charges do not hold limit). */
	@Query("""
		select coalesce(-sum(t.amountCents), 0) from Transaction t
		where t.cardId = :card and t.invoiceMonth > :current and t.type <> :payment
		and (t.seriesKind is null or t.seriesKind <> :fixed)
		""")
	long futureInvoicesTotal(@Param("card") UUID card, @Param("current") String current,
			@Param("payment") TransactionType payment, @Param("fixed") SeriesKind fixed);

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
	@Query("update Transaction t set t.paid = :paid where t.id in :ids and t.cardId is null")
	void setPaidOnAccountRows(@Param("ids") Collection<UUID> ids, @Param("paid") boolean paid);

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("update Transaction t set t.categoryId = :category where t.id in :ids and t.type in :types")
	void setCategory(@Param("ids") Collection<UUID> ids, @Param("category") UUID category,
			@Param("types") Collection<TransactionType> types);

}
