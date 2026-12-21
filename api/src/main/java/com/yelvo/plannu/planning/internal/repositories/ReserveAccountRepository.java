package com.yelvo.plannu.planning.internal.repositories;

import com.yelvo.plannu.planning.internal.entities.ReserveAccount;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface ReserveAccountRepository extends JpaRepository<ReserveAccount, UUID> {

	/** Ids of the linked accounts, in the order they were created. */
	@Query("select r.accountId from ReserveAccount r order by r.accountId")
	List<UUID> accountIds();

	boolean existsByAccountId(UUID accountId);

	@Modifying(flushAutomatically = true)
	@Query("delete from ReserveAccount r")
	void deleteAllLinks();

}
