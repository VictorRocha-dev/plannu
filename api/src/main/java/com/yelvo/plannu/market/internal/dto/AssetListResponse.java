package com.yelvo.plannu.market.internal.dto;

import com.yelvo.plannu.market.MarketAsset;
import java.util.List;

public record AssetListResponse(List<MarketAsset> assets) {
}
