package com.yelvo.plannu.ledger.internal.repositories;

import com.yelvo.plannu.ledger.internal.dto.EntryKind;
import com.yelvo.plannu.ledger.internal.dto.TransactionFilter;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import com.yelvo.plannu.ledger.internal.entities.TransactionTag;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.domain.Specification;

/**
 * The WHERE of the transactions list, as the old repo.ts listTransactions built it.
 */
public final class TransactionSpecs {

	private TransactionSpecs() {
	}

	/**
	 * @param categoryIds the categories to match, already expanded with their subcategories
	 */
	public static Specification<Transaction> of(TransactionFilter filter, Collection<UUID> categoryIds) {
		return (root, query, cb) -> {
			List<Predicate> where = new ArrayList<>();
			where.add(cb.between(root.get("date"), filter.start(), filter.end()));

			// Card purchases are listed one by one, so a bill payment would count the same money twice: it is left out,
			// except when the list is filtered by accounts alone (a bank statement).
			if (!filter.isStatement()) {
				where.add(cb.notEqual(root.get("type"), TransactionType.INVOICE_PAYMENT));
			}

			List<Predicate> origin = new ArrayList<>();
			if (!filter.accountIds().isEmpty()) {
				origin.add(cb.or(root.get("accountId").in(filter.accountIds()), root.get("toAccountId").in(filter.accountIds())));
			}
			if (!filter.cardIds().isEmpty()) {
				// A bill payment is on the card and on the account that paid it: only the account's list shows it.
				origin.add(cb.and(root.get("cardId").in(filter.cardIds()),
					cb.notEqual(root.get("type"), TransactionType.INVOICE_PAYMENT)));
			}
			if (!origin.isEmpty()) {
				where.add(cb.or(origin.toArray(Predicate[]::new)));
			}

			if (!filter.kinds().isEmpty()) {
				List<Predicate> kinds = new ArrayList<>();
				for (EntryKind kind : filter.kinds()) {
					kinds.add(switch (kind) {
						case TRANSFER -> cb.equal(root.get("type"), TransactionType.TRANSFER);
						case INCOME -> cb.or(cb.equal(root.get("type"), TransactionType.INCOME),
							cb.and(cb.equal(root.get("type"), TransactionType.ADJUSTMENT), cb.greaterThan(root.<Long>get("amountCents"), 0L)));
						case EXPENSE -> cb.or(root.get("type").in(TransactionType.EXPENSE, TransactionType.INVOICE_PAYMENT),
							cb.and(cb.equal(root.get("type"), TransactionType.ADJUSTMENT), cb.lessThan(root.<Long>get("amountCents"), 0L)));
					});
				}
				where.add(cb.or(kinds.toArray(Predicate[]::new)));
			}

			if (!filter.categoryIds().isEmpty()) {
				where.add(categoryIds.isEmpty() ? cb.disjunction() : root.get("categoryId").in(categoryIds));
			}

			if (!filter.tagIds().isEmpty()) {
				Subquery<Integer> tagged = query.subquery(Integer.class);
				Root<TransactionTag> link = tagged.from(TransactionTag.class);
				tagged.select(cb.literal(1)).where(
					cb.equal(link.get("id").get("transactionId"), root.get("id")),
					link.get("id").get("tagId").in(filter.tagIds()));
				where.add(cb.exists(tagged));
			}

			if (filter.search() != null && !filter.search().isBlank()) {
				String like = "%" + escape(filter.search().trim().toLowerCase()) + "%";
				where.add(cb.or(cb.like(cb.lower(root.get("description")), like, '\\'),
					cb.like(cb.lower(cb.coalesce(root.<String>get("notes"), "")), like, '\\')));
			}
			return cb.and(where.toArray(Predicate[]::new));
		};
	}

	/** The search text is literal: % and _ are not wildcards. */
	private static String escape(String text) {
		return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
	}

}
