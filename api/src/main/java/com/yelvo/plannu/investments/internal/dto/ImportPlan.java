package com.yelvo.plannu.investments.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * What the files propose for an account, before anything is saved.
 */
@Schema(description = "What the files propose for an account, before anything is saved.")
public record ImportPlan(List<PlannedFile> files, List<PlannedAsset> assets,
		@Schema(description = "Rows that belong to no asset: products Plannu does not know, options, subscription rights.")
		List<PlannedNote> others, List<String> warnings,
		@Schema(description = "Keys selected at first: everything new that adds up.") List<String> selected) {
}
