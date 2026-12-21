package com.yelvo.plannu.planning.internal.entities;

import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.TenantId;

/**
 * The limit one part has in a month that has values of its own.
 */
@Entity
@Table(name = "budget_month_parts")
public class BudgetMonthPart {

	@EmbeddedId
	public BudgetMonthPartId id;

	@TenantId
	UUID workspaceId;

	public long amountCents;

	protected BudgetMonthPart() {
	}

	public BudgetMonthPart(UUID partId, String month, long amountCents) {
		this.id = new BudgetMonthPartId(partId, month);
		this.amountCents = amountCents;
	}

}
