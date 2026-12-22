package com.yelvo.plannu.investments.internal.dto;

import java.time.LocalDate;

/**
 * A row that does not become a move, with the reason.
 *
 * @param warn worth a warning
 */
public record PlannedNote(int file, int line, LocalDate date, String label, String text, boolean warn) {
}
