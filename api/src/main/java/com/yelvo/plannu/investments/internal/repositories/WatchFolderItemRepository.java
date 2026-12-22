package com.yelvo.plannu.investments.internal.repositories;

import com.yelvo.plannu.investments.internal.entities.WatchFolderItem;
import com.yelvo.plannu.investments.internal.entities.WatchFolderItemId;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WatchFolderItemRepository extends JpaRepository<WatchFolderItem, WatchFolderItemId> {

	@Query("select i from WatchFolderItem i")
	List<WatchFolderItem> links();

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from WatchFolderItem i where i.id.watchId = :watch")
	void deleteOfWatch(@Param("watch") UUID watch);

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from WatchFolderItem i where i.id.folderId = :folder")
	void deleteOfFolder(@Param("folder") UUID folder);

}
