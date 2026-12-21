package com.yelvo.plannu.ledger.internal;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface TransactionTagRepository extends JpaRepository<TransactionTag, TransactionTagId> {

	@Query("select tt from TransactionTag tt where tt.id.transactionId in :ids")
	List<TransactionTag> findForTransactions(@Param("ids") Collection<UUID> ids);

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from TransactionTag tt where tt.id.transactionId = :id")
	void deleteForTransaction(@Param("id") UUID id);

	@Query("select tt.id.tagId, count(tt) from TransactionTag tt where tt.id.tagId in :ids group by tt.id.tagId")
	List<Object[]> countByTag(@Param("ids") Collection<UUID> ids);

}
