package com.yelvo.plannu.ledger.internal.repositories;

import com.yelvo.plannu.ledger.internal.entities.StatementImport;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface StatementImportRepository extends JpaRepository<StatementImport, UUID> {

	/** Newest first: ids are time-ordered. */
	@Query("select s from StatementImport s order by s.id desc")
	List<StatementImport> newest(Pageable page);

}
