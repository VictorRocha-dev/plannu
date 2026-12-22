package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;

@Schema(description = "The favorites, newest first, and the folders they are in.")
public record WatchlistResponse(List<Folder> folders, List<Favorite> favorites) {

	public record Folder(UUID id, String name) {
	}

	public record Favorite(UUID id, QuotedClass assetClass, String symbol, String name, List<UUID> folderIds,
			@Schema(nullable = true) Quote quote, @Schema(description = "The price is older than it should be.") boolean stale) {
	}

}
