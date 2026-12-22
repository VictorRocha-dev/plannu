package com.yelvo.plannu.investments.internal.repositories;

import com.yelvo.plannu.investments.internal.entities.WatchlistItem;
import com.yelvo.plannu.market.QuotedClass;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface WatchlistRepository extends JpaRepository<WatchlistItem, UUID> {

	/** Newest first. */
	@Query("select w from WatchlistItem w order by w.seq desc")
	List<WatchlistItem> newestFirst();

	Optional<WatchlistItem> findByAssetClassAndSymbol(QuotedClass assetClass, String symbol);

}
