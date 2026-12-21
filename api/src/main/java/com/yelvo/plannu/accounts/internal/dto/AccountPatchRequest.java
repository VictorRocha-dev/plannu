package com.yelvo.plannu.accounts.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Partial change: send at least one of the fields.")
public record AccountPatchRequest(
	@Schema(description = "Archive (true) or restore (false) the account.") Boolean archived,
	@Schema(description = "Count (true) or not (false) the account in the overall balance.") Boolean inTotal) {
}
