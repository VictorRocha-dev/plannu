package com.yelvo.plannu.planning.internal.entities;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * The total of a month that has values of its own (see {@link BudgetMonthPart} for the parts).
 */
@Entity
@Table(name = "budget_months")
public class BudgetMonth {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	/** "YYYY-MM". */
	public String month;

	public long totalCents;

	protected BudgetMonth() {
	}

	public BudgetMonth(String month, long totalCents) {
		this.month = month;
		this.totalCents = totalCents;
	}

}
