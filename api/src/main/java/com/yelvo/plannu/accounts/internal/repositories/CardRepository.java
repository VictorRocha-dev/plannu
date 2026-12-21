package com.yelvo.plannu.accounts.internal.repositories;

import com.yelvo.plannu.accounts.internal.entities.Card;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CardRepository extends JpaRepository<Card, UUID> {

	@Query("select c from Card c where :includeArchived = true or c.archived = false order by c.archived, c.position, c.name")
	List<Card> list(@Param("includeArchived") boolean includeArchived);

	@Query("select coalesce(max(c.position), 0) + 1 from Card c")
	int nextPosition();

}
