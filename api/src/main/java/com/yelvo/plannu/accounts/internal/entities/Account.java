package com.yelvo.plannu.accounts.internal.entities;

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
public class Account {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	public String name;

	public String institution;

	@Enumerated(EnumType.STRING)
	public AccountKind kind;

	public String color;

	public boolean archived;

	public boolean includeInTotal = true;

	public int position;

	Instant createdAt = Instant.now();

	protected Account() {
	}

	public Account(String name, String institution, AccountKind kind, String color, boolean includeInTotal, int position) {
		this.name = name;
		this.institution = institution;
		this.kind = kind;
		this.color = color;
		this.includeInTotal = includeInTotal;
		this.position = position;
	}

}
