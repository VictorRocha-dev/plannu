package com.yelvo.plannu.planning.internal.repositories;

import com.yelvo.plannu.planning.internal.entities.Reserve;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReserveRepository extends JpaRepository<Reserve, UUID> {

	/** The reserve of the workspace (the tenant filter leaves at most one row). */
	Optional<Reserve> findFirstBy();

	/** Creates the row of the workspace unless it exists; see {@code BudgetRepository#insertIfAbsent}. */
	@Modifying(flushAutomatically = true)
	@Query(value = """
		insert into reserves (workspace_id, target_cents, cdi_rate, yield_since)
		values (app_current_workspace(), :target, :cdiRate, :yieldSince)
		on conflict (workspace_id) do nothing
		""", nativeQuery = true)
	void insertIfAbsent(@Param("target") long target, @Param("cdiRate") double cdiRate,
			@Param("yieldSince") java.time.LocalDate yieldSince);

}
