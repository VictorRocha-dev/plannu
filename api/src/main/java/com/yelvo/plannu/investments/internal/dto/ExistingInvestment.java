package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.investments.internal.rules.AssetClass;
import java.util.List;
import java.util.UUID;

/**
 * An investment of the chosen account with its moves, oldest first.
 */
public record ExistingInvestment(UUID id, AssetClass assetClass, String symbol, String name, List<ExistingMove> moves) {
}
