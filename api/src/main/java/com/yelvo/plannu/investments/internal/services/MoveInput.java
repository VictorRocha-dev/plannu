package com.yelvo.plannu.investments.internal.services;

import com.yelvo.plannu.investments.internal.dto.MoneySide;
import com.yelvo.plannu.investments.internal.rules.MoveKind;
import java.time.LocalDate;

/**
 * A move to register, whoever asked for it: a person on the form or an import of files.
 *
 * @param quantity quoted classes, on buys and sells
 * @param amountCents total, positive
 * @param closes sell everything that is left
 */
public record MoveInput(MoveKind kind, LocalDate date, Double quantity, long amountCents, boolean closes, MoneySide side) {
}
