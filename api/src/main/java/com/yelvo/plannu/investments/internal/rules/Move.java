package com.yelvo.plannu.investments.internal.rules;

import java.time.LocalDate;

/**
 * A move of an investment as the position is worked out from it.
 *
 * @param quantity quoted classes only, on buys and sells
 * @param amountCents positive; on VALUE, what the investment was worth on that day
 * @param closes a sell that leaves nothing behind, whatever the estimate said
 * @param costOutCents sells: what the part sold had cost, fixed on the day it was registered, as a broker's note is;
 *                     null = work it out now
 */
public record Move(MoveKind kind, LocalDate date, Double quantity, long amountCents, boolean closes, Long costOutCents) {

	public static Move of(MoveKind kind, LocalDate date, Double quantity, long amountCents) {
		return new Move(kind, date, quantity, amountCents, false, null);
	}

}
