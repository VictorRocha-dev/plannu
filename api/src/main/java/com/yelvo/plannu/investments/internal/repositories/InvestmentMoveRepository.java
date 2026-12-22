package com.yelvo.plannu.investments.internal.repositories;

import com.yelvo.plannu.investments.internal.entities.InvestmentMove;
import com.yelvo.plannu.investments.internal.rules.MoveKind;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InvestmentMoveRepository extends JpaRepository<InvestmentMove, UUID> {

	/** In the order they count: on the same day, in the order they were typed. */
	@Query("select m from InvestmentMove m order by m.date, m.seq")
	List<InvestmentMove> everything();

	@Query("select m from InvestmentMove m where m.investmentId = :investment order by m.date, m.seq")
	List<InvestmentMove> ofInvestment(@Param("investment") UUID investment);

	@Query("select m from InvestmentMove m where m.investmentId in :investments order by m.date, m.seq")
	List<InvestmentMove> ofInvestments(@Param("investments") Collection<UUID> investments);

	@Query("select count(m) from InvestmentMove m where m.investmentId = :investment and m.kind = :kind")
	long countOfKind(@Param("investment") UUID investment, @Param("kind") MoveKind kind);

	@Query("select max(m.date) from InvestmentMove m where m.investmentId = :investment and m.kind = :kind")
	LocalDate lastDateOfKind(@Param("investment") UUID investment, @Param("kind") MoveKind kind);

	/** The newest sell of an investment other than {@code moveId}, dated after it (or the same day and typed later). */
	@Query("""
		select m from InvestmentMove m
		where m.investmentId = :investment and m.kind = :sell and m.id <> :moveId
		and (m.date > :date or (m.date = :date and m.seq > :seq))
		order by m.date desc, m.seq desc
		""")
	List<InvestmentMove> sellsAfter(@Param("investment") UUID investment, @Param("sell") MoveKind sell,
			@Param("moveId") UUID moveId, @Param("date") LocalDate date, @Param("seq") long seq);

	@Query("select m.importKey from InvestmentMove m where m.importKey in :keys")
	List<String> importedKeys(@Param("keys") Collection<String> keys);

	@Query("select m from InvestmentMove m where m.importBatchId = :batch")
	List<InvestmentMove> ofBatch(@Param("batch") UUID batch);

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from InvestmentMove m where m.investmentId = :investment")
	void deleteOfInvestment(@Param("investment") UUID investment);

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from InvestmentMove m where m.id in :ids")
	void deleteByIds(@Param("ids") Collection<UUID> ids);

	boolean existsByInvestmentId(UUID investmentId);

	long countByInvestmentId(UUID investmentId);

}
