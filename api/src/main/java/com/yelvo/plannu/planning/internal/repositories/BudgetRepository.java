package com.yelvo.plannu.planning.internal.repositories;

import com.yelvo.plannu.planning.internal.entities.Budget;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BudgetRepository extends JpaRepository<Budget, UUID> {

	/** The budget of the workspace (the tenant filter leaves at most one row). */
	Optional<Budget> findFirstBy();

	/**
	 * The budget of the workspace, locked until the transaction ends: saves of the plan and of a month run one at a
	 * time, so none of them finds a month row missing that another one is about to write.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select b from Budget b")
	Optional<Budget> lockFirst();

	/**
	 * Creates the row of the workspace unless it exists. Two first saves at once serialize on the unique key: the
	 * second waits for the first to commit, inserts nothing and goes on as an edit.
	 */
	@Modifying(flushAutomatically = true)
	@Query(value = """
		insert into budgets (workspace_id, total_cents, since_month)
		values (app_current_workspace(), :total, :sinceMonth)
		on conflict (workspace_id) do nothing
		""", nativeQuery = true)
	void insertIfAbsent(@Param("total") long total, @Param("sinceMonth") String sinceMonth);

}
