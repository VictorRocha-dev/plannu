package com.yelvo.plannu.investments.internal.entities;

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
 * A batch of investment moves brought in from files, which can be undone as one.
 */
@Entity
@Table(name = "investment_imports")
public class InvestmentImport {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	@Enumerated(EnumType.STRING)
	public ImportOrigin source;

	public String fileName;

	public UUID accountId;

	public Instant createdAt = Instant.now();

	protected InvestmentImport() {
	}

	public InvestmentImport(ImportOrigin source, String fileName, UUID accountId) {
		this.source = source;
		this.fileName = fileName;
		this.accountId = accountId;
	}

}
