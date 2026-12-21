package com.yelvo.plannu.catalog.internal.entities;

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
@Table(name = "categories")
public class Category {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	public String name;

	@Enumerated(EnumType.STRING)
	public CategoryKind kind;

	public String color;

	public String icon;

	public UUID parentId;

	public boolean archived;

	public String systemKey;

	Instant createdAt = Instant.now();

	protected Category() {
	}

	public Category(String name, CategoryKind kind, String color, String icon, UUID parentId) {
		this.name = name;
		this.kind = kind;
		this.color = color;
		this.icon = icon;
		this.parentId = parentId;
	}

	public boolean isSystem() {
		return systemKey != null;
	}

}
