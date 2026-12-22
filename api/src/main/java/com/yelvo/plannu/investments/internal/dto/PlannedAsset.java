package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.investments.internal.rules.AssetClass;
import com.yelvo.plannu.investments.internal.rules.FixedProduct;
import com.yelvo.plannu.investments.internal.rules.FixedTerms;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * One asset of the files with the moves Plannu can take.
 */
@Schema(description = "One asset of the files with the moves Plannu can take.")
public class PlannedAsset {

	public String key;
	public AssetClass assetClass;
	@Schema(nullable = true)
	public String symbol;
	public String name;
	@Schema(nullable = true)
	public FixedProduct product;
	@Schema(nullable = true)
	public FixedTerms terms;
	@Schema(description = "Something to check after the import (a kind guessed by the code, a rate to inform).", nullable = true)
	public String note;
	@Schema(description = "Already in the chosen account.", nullable = true)
	public UUID investmentId;
	@Schema(description = "Oldest first.")
	public List<ExistingMove> existing = new ArrayList<>();
	@Schema(description = "Oldest first.")
	public List<PlannedMove> moves = new ArrayList<>();
	public List<PlannedNote> notes = new ArrayList<>();
	@Schema(description = "Rows left out of the first selection, by key, and why.")
	public Map<String, String> blocked = new LinkedHashMap<>();
	@Schema(description = "What the Posição file says is held; null without one.", nullable = true)
	public Double b3Quantity;

}
