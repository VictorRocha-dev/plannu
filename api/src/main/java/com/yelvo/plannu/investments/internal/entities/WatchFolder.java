package com.yelvo.plannu.investments.internal.entities;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * A folder of favorites.
 */
@Entity
@Table(name = "watch_folders")
public class WatchFolder {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	public String name;

	public int position;

	protected WatchFolder() {
	}

	public WatchFolder(String name, int position) {
		this.name = name;
		this.position = position;
	}

}
