package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Entradas, Saídas, Resultado and Saldo of a period. expenseCents is negative; balanceCents is the "
	+ "balance at the end of the period, from the balance before the first one.")
public record FlowRowResponse(String key, String label, long incomeCents, long expenseCents, long resultCents,
		long balanceCents) {
}
