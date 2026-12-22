package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.investments.internal.rules.MoveKind;
import java.time.LocalDate;

/**
 * A move already in an investment of the chosen account.
 */
public record ExistingMove(MoveKind kind, LocalDate date, Double quantity, long amountCents, String importKey) {
}
