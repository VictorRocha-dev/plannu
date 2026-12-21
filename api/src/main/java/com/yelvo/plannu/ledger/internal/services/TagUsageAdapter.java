package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.catalog.TagUsage;
import com.yelvo.plannu.ledger.internal.repositories.TransactionTagRepository;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * How many transactions carry each tag, for the catalog module.
 */
@Component
@Transactional(readOnly = true)
class TagUsageAdapter implements TagUsage {

	private final TransactionTagRepository transactionTags;

	TagUsageAdapter(TransactionTagRepository transactionTags) {
		this.transactionTags = transactionTags;
	}

	@Override
	public Map<UUID, Long> counts(Collection<UUID> tagIds) {
		Map<UUID, Long> counts = new HashMap<>();
		if (!tagIds.isEmpty()) {
			for (Object[] row : transactionTags.countByTag(tagIds)) {
				counts.put((UUID) row[0], ((Number) row[1]).longValue());
			}
		}
		return counts;
	}

}
