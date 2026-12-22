package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.ledger.internal.dto.TransactionResponse;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import com.yelvo.plannu.ledger.internal.entities.TransactionTag;
import com.yelvo.plannu.ledger.internal.repositories.AttachmentRepository;
import com.yelvo.plannu.ledger.internal.repositories.TransactionTagRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Builds responses with the tags and attachment counts of a whole list in two queries, not two per row.
 */
@Component
class TransactionAssembler {

	private final TransactionTagRepository transactionTags;
	private final AttachmentRepository attachments;

	TransactionAssembler(TransactionTagRepository transactionTags, AttachmentRepository attachments) {
		this.transactionTags = transactionTags;
		this.attachments = attachments;
	}

	List<TransactionResponse> assemble(Collection<Transaction> rows) {
		if (rows.isEmpty()) {
			return List.of();
		}
		List<UUID> ids = rows.stream().map(t -> t.id).toList();
		Map<UUID, List<UUID>> tagsByTransaction = new HashMap<>();
		for (TransactionTag link : transactionTags.findForTransactions(ids)) {
			tagsByTransaction.computeIfAbsent(link.id.transactionId(), k -> new ArrayList<>()).add(link.id.tagId());
		}
		Map<UUID, Long> counts = new HashMap<>();
		for (Object[] row : attachments.countByTransaction(ids)) {
			counts.put((UUID) row[0], ((Number) row[1]).longValue());
		}
		return rows.stream().map(t -> new TransactionResponse(t.id, t.type, t.description, t.amountCents, t.date,
			t.purchaseDate, t.paid, t.accountId, t.toAccountId, t.cardId, t.invoiceMonth, t.categoryId, t.notes,
			t.seriesId, t.seriesKind, t.periodicity, t.installmentNumber, t.installmentTotal,
			tagsByTransaction.getOrDefault(t.id, List.of()), counts.getOrDefault(t.id, 0L),
			t.budgetPlace() == null ? null : t.budgetPlace().text(), t.reserveKind, t.investmentKind)).toList();
	}

	TransactionResponse assemble(Transaction row) {
		return assemble(List.of(row)).get(0);
	}

}
