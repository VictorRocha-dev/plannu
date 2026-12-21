package com.yelvo.plannu.accounts.internal;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

record CardResponse(UUID id, String name, @Schema(nullable = true) String institution, @Schema(nullable = true) String color,
		long limitCents, int closingDay, int dueDay, @Schema(nullable = true) UUID paymentAccountId,
		boolean archived, int position) {

	static CardResponse from(Card card) {
		return new CardResponse(card.id, card.name, card.institution, card.color, card.limitCents, card.closingDay,
			card.dueDay, card.paymentAccountId, card.archived, card.position);
	}

}
