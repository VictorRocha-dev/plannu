package com.yelvo.plannu.accounts.internal.entities;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

@Entity
@Table(name = "cards")
public class Card {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	public String name;

	public String institution;

	public String color;

	public long limitCents;

	public int closingDay;

	public int dueDay;

	public UUID paymentAccountId;

	public boolean archived;

	public int position;

	Instant createdAt = Instant.now();

	protected Card() {
	}

	public Card(int position) {
		this.position = position;
	}

}
