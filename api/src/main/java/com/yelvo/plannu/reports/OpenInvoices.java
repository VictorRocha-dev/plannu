package com.yelvo.plannu.reports;

import java.util.List;

/**
 * What the reports module needs to know about card invoices. The ledger module implements it: the carry of a
 * partially paid invoice into the next one is a rule of the ledger, and the reports only read its outcome (the same
 * direction as planning.BudgetActivity: the reader declares the need and does not depend on the ledger).
 */
public interface OpenInvoices {

	/**
	 * Invoices that still owe something, card by card (as the cards are listed) and oldest first within a card.
	 *
	 * @param includeArchivedCards whether the cards that were archived count
	 */
	List<OpenInvoice> owed(boolean includeArchivedCards);

}
