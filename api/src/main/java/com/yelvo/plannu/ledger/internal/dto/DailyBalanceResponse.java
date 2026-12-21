package com.yelvo.plannu.ledger.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;

@Schema(description = "The balance of the accounts that count in the Saldo Geral at the end of a day.")
public record DailyBalanceResponse(LocalDate date, long balanceCents) {
}
