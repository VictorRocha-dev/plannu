package com.yelvo.plannu.ledger.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Totals bar of a list, in cents. Every listed row counts by its sign, paid or not. "
	+ "Transfers count zero, except in the statement of a single account (direction of the transfer).")
public record TransactionTotals(long income, long expense, long transfers, long total) {
}
