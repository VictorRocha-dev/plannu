package com.yelvo.plannu.ledger.internal.entities;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * The columns of the last CSV imported for an account or a card, offered again with the next file. The mapping is kept as
 * JSON text and checked again when it is read.
 */
@Entity
@Table(name = "csv_presets")
public class CsvPreset {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	public UUID accountId;

	public UUID cardId;

	public String mapping;

	protected CsvPreset() {
	}

	public CsvPreset(UUID accountId, UUID cardId, String mapping) {
		this.accountId = accountId;
		this.cardId = cardId;
		this.mapping = mapping;
	}

}
