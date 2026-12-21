package com.yelvo.plannu.catalog.internal.repositories;

import com.yelvo.plannu.catalog.internal.entities.Tag;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface TagRepository extends JpaRepository<Tag, UUID> {

	@Query("select t from Tag t order by lower(t.name)")
	List<Tag> list();

	@Query("select t from Tag t where lower(t.name) = lower(:name)")
	Optional<Tag> findByNameIgnoreCase(String name);

}
