package com.yelvo.plannu.ledger.internal;

import com.yelvo.plannu.ledger.internal.rules.Periodicity;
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
class Transaction {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	UUID id;

	@TenantId
	UUID workspaceId;

	@Enumerated(EnumType.STRING)
	TransactionType type;

	String description;

	long amountCents;

	LocalDate date;

	LocalDate purchaseDate;

	boolean paid;

	UUID accountId;

	UUID toAccountId;

	UUID cardId;

	String invoiceMonth;

	UUID categoryId;

	String notes;

	UUID seriesId;

	@Enumerated(EnumType.STRING)
	SeriesKind seriesKind;

	@Enumerated(EnumType.STRING)
	Periodicity periodicity;

	Integer installmentNumber;

	Integer installmentTotal;

	Instant createdAt = Instant.now();

	protected Transaction() {
	}

	Transaction(TransactionType type, String description, long amountCents, LocalDate date) {
		this.type = type;
		this.description = description;
		this.amountCents = amountCents;
		this.date = date;
		this.purchaseDate = date;
	}

}
