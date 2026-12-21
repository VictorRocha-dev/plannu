package com.yelvo.plannu.accounts.internal.repositories;

import com.yelvo.plannu.accounts.internal.entities.Account;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AccountRepository extends JpaRepository<Account, UUID> {

	@Query("select a from Account a where :includeArchived = true or a.archived = false order by a.archived, a.position, a.name")
	List<Account> list(@Param("includeArchived") boolean includeArchived);

	@Query("select a from Account a where a.id in :ids order by a.position, a.name")
	List<Account> findByIds(@Param("ids") Collection<UUID> ids);

	@Query("select a.id from Account a where a.archived = false and a.includeInTotal = true")
	List<UUID> idsCountedInTotal();

	@Query("select coalesce(max(a.position), 0) + 1 from Account a")
	int nextPosition();

}
