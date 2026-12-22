package com.yelvo.plannu.ledger.internal.entities;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * A statement file brought in: its transactions carry its id, so the whole batch can be undone.
 */
@Entity
@Table(name = "statement_imports")
public class StatementImport {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	@Enumerated(EnumType.STRING)
	public StatementSource source;

	public String fileName;

	/** The account or the card the rows went to; null once it is gone. */
	public UUID accountId;

	public UUID cardId;

	public Instant createdAt = Instant.now();

	protected StatementImport() {
	}

	public StatementImport(StatementSource source, String fileName, UUID accountId, UUID cardId) {
		this.source = source;
		this.fileName = fileName;
		this.accountId = accountId;
		this.cardId = cardId;
	}

}
