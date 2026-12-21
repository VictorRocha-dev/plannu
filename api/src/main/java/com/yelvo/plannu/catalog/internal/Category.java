package com.yelvo.plannu.catalog.internal;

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
class Category {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	UUID id;

	@TenantId
	UUID workspaceId;

	String name;

	@Enumerated(EnumType.STRING)
	CategoryKind kind;

	String color;

	String icon;

	UUID parentId;

	boolean archived;

	String systemKey;

	Instant createdAt = Instant.now();

	protected Category() {
	}

	Category(String name, CategoryKind kind, String color, String icon, UUID parentId) {
		this.name = name;
		this.kind = kind;
		this.color = color;
		this.icon = icon;
		this.parentId = parentId;
	}

	boolean isSystem() {
		return systemKey != null;
	}

}
