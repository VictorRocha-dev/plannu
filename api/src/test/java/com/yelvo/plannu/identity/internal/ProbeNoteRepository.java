package com.yelvo.plannu.identity.internal;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface ProbeNoteRepository extends JpaRepository<ProbeNote, UUID> {
}
