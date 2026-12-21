package com.yelvo.plannu.planning.internal.repositories;

import com.yelvo.plannu.planning.internal.entities.BudgetMonth;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BudgetMonthRepository extends JpaRepository<BudgetMonth, UUID> {

	Optional<BudgetMonth> findByMonth(String month);

	boolean existsByMonth(String month);

	/** Removes the months from {@code month} on (their parts go with them, by a database rule). Entities of those months
	 * must not be in use: the persistence context is not cleared. */
	@Modifying(flushAutomatically = true)
	@Query("delete from BudgetMonth m where m.month >= :month")
	void deleteFrom(@Param("month") String month);

}
