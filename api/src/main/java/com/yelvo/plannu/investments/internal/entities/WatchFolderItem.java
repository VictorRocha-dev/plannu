package com.yelvo.plannu.investments.internal.entities;

import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.TenantId;

/**
 * A favorite inside a folder.
 */
@Entity
@Table(name = "watch_folder_items")
public class WatchFolderItem {

	@EmbeddedId
	public WatchFolderItemId id;

	@TenantId
	UUID workspaceId;

	protected WatchFolderItem() {
	}

	public WatchFolderItem(UUID folderId, UUID watchId) {
		this.id = new WatchFolderItemId(folderId, watchId);
	}

}
