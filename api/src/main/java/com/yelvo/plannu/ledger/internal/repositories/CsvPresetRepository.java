package com.yelvo.plannu.ledger.internal.repositories;

import com.yelvo.plannu.ledger.internal.entities.CsvPreset;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CsvPresetRepository extends JpaRepository<CsvPreset, UUID> {

	Optional<CsvPreset> findByAccountId(UUID accountId);

	Optional<CsvPreset> findByCardId(UUID cardId);

}
