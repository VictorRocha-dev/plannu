package com.yelvo.plannu.accounts.internal;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

@Entity
@Table(name = "cards")
class Card {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	UUID id;

	@TenantId
	UUID workspaceId;

	String name;

	String institution;

	String color;

	long limitCents;

	int closingDay;

	int dueDay;

	UUID paymentAccountId;

	boolean archived;

	int position;

	Instant createdAt = Instant.now();

	protected Card() {
	}

	Card(int position) {
		this.position = position;
	}

}
