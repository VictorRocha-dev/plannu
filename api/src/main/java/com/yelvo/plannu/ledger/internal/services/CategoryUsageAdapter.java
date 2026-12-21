package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.catalog.CategoryUsage;
import com.yelvo.plannu.ledger.internal.repositories.TransactionRepository;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Answers what the catalog module asks about the use of its categories. Depends on the repository only, so the
 * catalog services that call it do not form a cycle with the services of this module.
 */
@Component
@Transactional
class CategoryUsageAdapter implements CategoryUsage {

	private final TransactionRepository transactions;

	CategoryUsageAdapter(TransactionRepository transactions) {
		this.transactions = transactions;
	}

	@Override
	@Transactional(readOnly = true)
	public Map<UUID, Long> counts(Collection<UUID> categoryIds) {
		Map<UUID, Long> counts = new HashMap<>();
		if (!categoryIds.isEmpty()) {
			for (Object[] row : transactions.countByCategory(categoryIds)) {
				counts.put((UUID) row[0], ((Number) row[1]).longValue());
			}
		}
		return counts;
	}

	@Override
	public void reassign(UUID from, UUID to) {
		transactions.reassignCategory(from, to);
	}

}
