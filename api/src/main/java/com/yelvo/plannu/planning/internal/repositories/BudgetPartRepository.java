package com.yelvo.plannu.planning.internal.repositories;

import com.yelvo.plannu.planning.internal.entities.BudgetPart;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BudgetPartRepository extends JpaRepository<BudgetPart, UUID> {

	List<BudgetPart> findAllByOrderByPositionAscIdAsc();

}
