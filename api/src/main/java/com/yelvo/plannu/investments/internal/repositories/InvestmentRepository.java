package com.yelvo.plannu.investments.internal.repositories;

import com.yelvo.plannu.investments.internal.entities.Investment;
import com.yelvo.plannu.investments.internal.rules.AssetClass;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InvestmentRepository extends JpaRepository<Investment, UUID> {

	@Query("select i from Investment i order by i.createdAt, i.id")
	List<Investment> everything();

	@Query("select i from Investment i where i.accountId = :account order by i.createdAt, i.id")
	List<Investment> ofAccount(@Param("account") UUID account);

	Optional<Investment> findFirstByAccountIdAndAssetClassAndSymbol(UUID accountId, AssetClass assetClass, String symbol);

	boolean existsByAccountId(UUID accountId);

	/** The name of an account that holds investments and is not in the list. */
	@Query("select distinct i.accountId from Investment i where i.accountId is not null and i.accountId not in :keep")
	List<UUID> accountsOutside(@Param("keep") Collection<UUID> keep);

}
