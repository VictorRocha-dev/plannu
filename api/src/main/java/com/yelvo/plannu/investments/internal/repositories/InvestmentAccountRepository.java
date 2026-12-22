package com.yelvo.plannu.investments.internal.repositories;

import com.yelvo.plannu.investments.internal.entities.InvestmentAccount;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface InvestmentAccountRepository extends JpaRepository<InvestmentAccount, UUID> {

	boolean existsByAccountId(UUID accountId);

	@Query("select i.accountId from InvestmentAccount i")
	List<UUID> accountIds();

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from InvestmentAccount i")
	void deleteAllLinks();

}
