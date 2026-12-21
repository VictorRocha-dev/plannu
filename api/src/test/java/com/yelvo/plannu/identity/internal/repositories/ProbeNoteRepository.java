package com.yelvo.plannu.identity.internal.repositories;

import com.yelvo.plannu.identity.internal.entities.ProbeNote;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ProbeNoteRepository extends JpaRepository<ProbeNote, UUID> {
}
