package com.yelvo.plannu.planning.internal.services;

import com.yelvo.plannu.planning.BudgetPartLookup;
import com.yelvo.plannu.planning.BudgetPartRef;
import com.yelvo.plannu.planning.internal.dto.PartKind;
import com.yelvo.plannu.planning.internal.repositories.BudgetPartRepository;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Depends on the repository only, so the ledger services that call it do not form a cycle with the budget service.
 */
@Component
@Transactional(readOnly = true)
class BudgetPartLookupImpl implements BudgetPartLookup {

	private final BudgetPartRepository parts;

	BudgetPartLookupImpl(BudgetPartRepository parts) {
		this.parts = parts;
	}

	@Override
	public Optional<BudgetPartRef> find(UUID id) {
		return parts.findById(id).map(part -> new BudgetPartRef(part.id, part.kind == PartKind.SAVING));
	}

	@Override
	public boolean hasBudget() {
		return parts.count() > 0;
	}

}
