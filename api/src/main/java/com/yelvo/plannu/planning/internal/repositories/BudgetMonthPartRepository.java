package com.yelvo.plannu.planning.internal.repositories;

import com.yelvo.plannu.planning.internal.entities.BudgetMonthPart;
import com.yelvo.plannu.planning.internal.entities.BudgetMonthPartId;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BudgetMonthPartRepository extends JpaRepository<BudgetMonthPart, BudgetMonthPartId> {

	@Query("select p from BudgetMonthPart p where p.id.month = :month")
	List<BudgetMonthPart> findByMonth(@Param("month") String month);

	@Modifying(flushAutomatically = true)
	@Query("delete from BudgetMonthPart p where p.id.month = :month")
	void deleteByMonth(@Param("month") String month);

}
