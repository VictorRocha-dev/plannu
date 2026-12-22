package com.yelvo.plannu.investments.internal.rules;

import java.time.LocalDate;

/**
 * One line of a file, as written there. What it means is decided by {@link B3Rows#classify}.
 *
 * @param line line of the sheet, from 1, for the messages
 * @param type "Transferência - Liquidação", "Compra", "Dividendo"... as written
 * @param product "PETR4 - PETROLEO BRASILEIRO S/A", "Tesouro Selic 2029", or the bare code of a trade
 * @param market trades only: "Mercado à Vista", "Mercado Fracionário"...
 * @param price in reais
 */
public record RawRow(ImportSource source, int line, LocalDate date, String type, Direction direction, String product,
		String institution, String market, Double quantity, Double price, Long totalCents) {
}
