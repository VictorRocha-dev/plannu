package com.yelvo.plannu.ledger.internal.repositories;

import com.yelvo.plannu.ledger.internal.entities.Attachment;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AttachmentRepository extends JpaRepository<Attachment, UUID> {

	List<Attachment> findByTransactionIdOrderByCreatedAtAscIdAsc(UUID transactionId);

	long countByTransactionId(UUID transactionId);

	List<Attachment> findByTransactionIdIn(Collection<UUID> transactionIds);

	List<Attachment> findByIdInAndTransactionId(Collection<UUID> ids, UUID transactionId);

	@Query("select a.transactionId, count(a) from Attachment a where a.transactionId in :ids group by a.transactionId")
	List<Object[]> countByTransaction(@Param("ids") Collection<UUID> ids);

	/** The bytes of every file of the workspace (the rows are the workspace's own: tenant filter and row level security). */
	@Query("select coalesce(sum(a.size), 0) from Attachment a")
	long totalBytes();

	/**
	 * Holds a lock of the workspace until the transaction ends, so two uploads cannot both see room for the last megabytes.
	 * Nothing is stored and no table is locked.
	 */
	@Query(value = "select 1 from (select pg_advisory_xact_lock(hashtextextended(:key, 0))) as locked", nativeQuery = true)
	int lockQuota(@Param("key") String key);

	@Query("select t from Transaction t where t.id = :id")
	Optional<Transaction> findTransaction(@Param("id") UUID id);

	/** Serializes uploads to one transaction so the limit of files cannot be passed by two requests at once. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select t from Transaction t where t.id = :id")
	Optional<Transaction> lockTransaction(@Param("id") UUID id);

}
