package com.yelvo.plannu.catalog.internal.repositories;

import com.yelvo.plannu.catalog.internal.entities.Category;
import com.yelvo.plannu.catalog.internal.entities.CategoryKind;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CategoryRepository extends JpaRepository<Category, UUID> {

	@Query("select c from Category c where :includeArchived = true or c.archived = false order by c.kind, lower(c.name)")
	List<Category> list(@Param("includeArchived") boolean includeArchived);

	Optional<Category> findBySystemKey(String systemKey);

	long countBySystemKeyIsNotNull();

	@Query("select c.id from Category c where c.id in :ids or c.parentId in :ids")
	List<UUID> idsWithSubcategories(@Param("ids") java.util.Collection<UUID> ids);

	boolean existsByParentId(UUID parentId);

	@Query("select c.id from Category c where c.archived = false and c.kind = :kind")
	List<UUID> activeIdsOfKind(@Param("kind") CategoryKind kind);

	/** Native on purpose: the workspace comes from the transaction setting, the same one Row Level Security checks. */
	@Modifying
	@Query(value = """
		INSERT INTO categories (workspace_id, name, kind, color, icon, system_key)
		VALUES (app_current_workspace(), :name, :kind, :color, :icon, :systemKey)
		ON CONFLICT (workspace_id, system_key) DO NOTHING
		""", nativeQuery = true)
	void insertSystemCategory(@Param("name") String name, @Param("kind") String kind, @Param("color") String color,
			@Param("icon") String icon, @Param("systemKey") String systemKey);

}
