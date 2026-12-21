package com.yelvo.plannu.accounts.internal;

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
@Table(name = "accounts")
class Account {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	UUID id;

	@TenantId
	UUID workspaceId;

	String name;

	String institution;

	@Enumerated(EnumType.STRING)
	AccountKind kind;

	String color;

	boolean archived;

	boolean includeInTotal = true;

	int position;

	Instant createdAt = Instant.now();

	protected Account() {
	}

	Account(String name, String institution, AccountKind kind, String color, boolean includeInTotal, int position) {
		this.name = name;
		this.institution = institution;
		this.kind = kind;
		this.color = color;
		this.includeInTotal = includeInTotal;
		this.position = position;
	}

}
