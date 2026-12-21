package com.yelvo.plannu.preferences.internal.repositories;

import com.yelvo.plannu.preferences.internal.entities.WorkspacePreferences;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PreferencesRepository extends JpaRepository<WorkspacePreferences, UUID> {

	/** The preferences of the workspace (the tenant filter leaves at most one row). */
	Optional<WorkspacePreferences> findFirstBy();

	/** Safe under two first saves at once: the unique key on workspace_id turns the second into an update. */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query(value = """
		insert into preferences (workspace_id, transactions_order, daily_balance)
		values (app_current_workspace(), :order, :dailyBalance)
		on conflict (workspace_id) do update
		set transactions_order = excluded.transactions_order, daily_balance = excluded.daily_balance
		""", nativeQuery = true)
	void upsert(@Param("order") String order, @Param("dailyBalance") boolean dailyBalance);

}
