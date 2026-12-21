package com.yelvo.plannu.reports;

import java.time.LocalDate;
import java.util.UUID;

/**
 * A card invoice with something still owed.
 *
 * @param cardId the card
 * @param month the month the invoice is due (YYYY-MM)
 * @param dueDate the day it is due
 * @param owedCents what is still owed, positive (after the balance carried over from earlier invoices)
 */
public record OpenInvoice(UUID cardId, String month, LocalDate dueDate, long owedCents) {
}
