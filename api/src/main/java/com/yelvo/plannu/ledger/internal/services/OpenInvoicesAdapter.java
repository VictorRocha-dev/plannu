package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.ledger.internal.dto.InvoiceResponse;
import com.yelvo.plannu.reports.OpenInvoice;
import com.yelvo.plannu.reports.OpenInvoices;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Answers what the reports module asks about card invoices, from the same invoices the ledger shows (with the balance
 * carried from one invoice into the next), so a report and the invoice screen never disagree.
 */
@Component
@Transactional(readOnly = true)
class OpenInvoicesAdapter implements OpenInvoices {

	private final InvoiceService invoices;
	private final AccountDirectory accounts;
	private final Clock clock;

	OpenInvoicesAdapter(InvoiceService invoices, AccountDirectory accounts, Clock clock) {
		this.invoices = invoices;
		this.accounts = accounts;
		this.clock = clock;
	}

	@Override
	public List<OpenInvoice> owed(boolean includeArchivedCards) {
		LocalDate today = LocalDate.now(clock);
		List<OpenInvoice> owed = new ArrayList<>();
		accounts.cards(includeArchivedCards).forEach(card -> {
			for (InvoiceResponse invoice : invoices.invoicesOf(card, today)) {
				long left = -invoice.totalCents() - invoice.paidCents();
				if (left > 0) {
					owed.add(new OpenInvoice(card.id(), invoice.month(), invoice.dueDate(), left));
				}
			}
		});
		return owed;
	}

}
