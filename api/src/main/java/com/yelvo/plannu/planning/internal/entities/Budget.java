package com.yelvo.plannu.planning.internal.entities;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * The budget of a workspace: an amount for the month, split into parts. A workspace has at most one.
 */
@Entity
@Table(name = "budgets")
public class Budget {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	public long totalCents;

	/** "YYYY-MM": the first month of the budget. */
	public String sinceMonth;

	Instant createdAt = Instant.now();

	protected Budget() {
	}

	public Budget(long totalCents, String sinceMonth) {
		this.totalCents = totalCents;
		this.sinceMonth = sinceMonth;
	}

}
