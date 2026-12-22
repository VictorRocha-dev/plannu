package com.yelvo.plannu.investments.internal.repositories;

import com.yelvo.plannu.investments.internal.entities.WatchFolder;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WatchFolderRepository extends JpaRepository<WatchFolder, UUID> {

	@Query("select f from WatchFolder f order by f.position, f.id")
	List<WatchFolder> ordered();

	@Query("select f from WatchFolder f where lower(f.name) = lower(:name)")
	Optional<WatchFolder> findByNameIgnoringCase(@Param("name") String name);

	@Query("select coalesce(max(f.position), 0) + 1 from WatchFolder f")
	int nextPosition();

}
