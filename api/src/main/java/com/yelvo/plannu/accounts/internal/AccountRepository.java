package com.yelvo.plannu.accounts.internal;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface AccountRepository extends JpaRepository<Account, UUID> {

	@Query("select a from Account a where :includeArchived = true or a.archived = false order by a.archived, a.position, a.name")
	List<Account> list(@Param("includeArchived") boolean includeArchived);

	@Query("select coalesce(max(a.position), 0) + 1 from Account a")
	int nextPosition();

}
