package com.yelvo.plannu.ledger.internal.entities;

import com.yelvo.plannu.investments.InvestmentKind;
import com.yelvo.plannu.ledger.internal.dto.SeriesKind;
import com.yelvo.plannu.ledger.internal.rules.Periodicity;
import com.yelvo.plannu.planning.BudgetPlace;
import com.yelvo.plannu.planning.ReserveKind;
import com.yelvo.plannu.planning.WithdrawReason;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * One row of the ledger. Money is signed cents: expenses and invoice payments are negative. A transfer is one row
 * (accountId is the source, toAccountId the destination, the amount positive). Card items carry cardId and
 * invoiceMonth ("YYYY-MM", the month the invoice is due).
 */
@Entity
@Table(name = "transactions")
public class Transaction {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	@Enumerated(EnumType.STRING)
	public TransactionType type;

	public String description;

	public long amountCents;

	public LocalDate date;

	public LocalDate purchaseDate;

	public boolean paid;

	public UUID accountId;

	public UUID toAccountId;

	public UUID cardId;

	public String invoiceMonth;

	public UUID categoryId;

	public String notes;

	public UUID seriesId;

	@Enumerated(EnumType.STRING)
	public SeriesKind seriesKind;

	@Enumerated(EnumType.STRING)
	public Periodicity periodicity;

	public Integer installmentNumber;

	public Integer installmentTotal;

	/** Where an expense counts in the budget; null (with no part) = in no part. */
	@Enumerated(EnumType.STRING)
	public BudgetRule budgetRule;

	public UUID budgetPartId;

	/** Set on the moves made on the reserve page and on the yield posted to a reserve account. */
	@Enumerated(EnumType.STRING)
	public ReserveKind reserveKind;

	/** Why a withdrawal left the reserve. */
	@Enumerated(EnumType.STRING)
	public WithdrawReason reserveReason;

	/** The move of Investimentos that made this lançamento: it is only changed through it. */
	public UUID investmentMoveId;

	@Enumerated(EnumType.STRING)
	public InvestmentKind investmentKind;

	/** The import of a statement that brought this lançamento, and which row of the file it was. */
	public UUID importBatchId;

	public String importKey;

	public Instant createdAt = Instant.now();

	protected Transaction() {
	}

	public Transaction(TransactionType type, String description, long amountCents, LocalDate date) {
		this.type = type;
		this.description = description;
		this.amountCents = amountCents;
		this.date = date;
		this.purchaseDate = date;
	}

	/** The place in the budget, or null when the transaction is in no part. */
	public BudgetPlace budgetPlace() {
		return budgetRule == null ? null : budgetRule == BudgetRule.FREE ? BudgetPlace.FREE : BudgetPlace.part(budgetPartId);
	}

	public void placeInBudget(BudgetPlace place) {
		budgetRule = place == null ? null : place.free() ? BudgetRule.FREE : BudgetRule.PART;
		budgetPartId = place == null || place.free() ? null : place.partId();
	}

}
