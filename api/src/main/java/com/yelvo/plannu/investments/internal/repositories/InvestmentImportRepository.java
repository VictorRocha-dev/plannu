package com.yelvo.plannu.investments.internal.repositories;

import com.yelvo.plannu.investments.internal.entities.InvestmentImport;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InvestmentImportRepository extends JpaRepository<InvestmentImport, UUID> {
}
