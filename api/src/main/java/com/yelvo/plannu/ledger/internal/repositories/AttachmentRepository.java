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

	@Query("select t from Transaction t where t.id = :id")
	Optional<Transaction> findTransaction(@Param("id") UUID id);

	/** Serializes uploads to one transaction so the limit of files cannot be passed by two requests at once. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select t from Transaction t where t.id = :id")
	Optional<Transaction> lockTransaction(@Param("id") UUID id);

}
