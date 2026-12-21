package com.yelvo.plannu.planning.internal.entities;

import com.yelvo.plannu.planning.internal.dto.PartKind;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

@Entity
@Table(name = "budget_parts")
public class BudgetPart {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	public String name;

	/** Key of the icon set of the apps. */
	public String icon;

	/** Hex without "#", one of the colors of the budget. */
	public String color;

	@Enumerated(EnumType.STRING)
	public PartKind kind;

	public long amountCents;

	public int position;

	Instant createdAt = Instant.now();

	protected BudgetPart() {
	}

	public BudgetPart(String name, String icon, String color, PartKind kind, long amountCents, int position) {
		this.name = name;
		this.icon = icon;
		this.color = color;
		this.kind = kind;
		this.amountCents = amountCents;
		this.position = position;
	}

}
