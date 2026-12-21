package com.yelvo.plannu.reports.internal.services;

import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.accounts.CardRef;
import com.yelvo.plannu.reports.OpenInvoices;
import com.yelvo.plannu.reports.internal.dto.CategoryTotalResponse;
import com.yelvo.plannu.reports.internal.dto.MonthTotalsResponse;
import com.yelvo.plannu.reports.internal.dto.PendingBillResponse;
import com.yelvo.plannu.reports.internal.dto.PendingKind;
import com.yelvo.plannu.reports.internal.dto.ReportBasis;
import com.yelvo.plannu.reports.internal.dto.ReportKind;
import com.yelvo.plannu.reports.internal.dto.ReportRowResponse;
import com.yelvo.plannu.reports.internal.repositories.OverviewRepository;
import com.yelvo.plannu.reports.internal.repositories.RowScope;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The reads behind the widgets of the home: monthTotals, categoryTotals, reportTransactions and pendingItems of
 * web/src/server/repo.ts.
 */
@Service
@Transactional(readOnly = true)
public class OverviewService {

	/** "Próximos vencimentos": what is overdue plus what is due in the next months. */
	static final int HORIZON_MONTHS = 3;

	private final OverviewRepository overview;
	private final AccountDirectory accounts;
	private final OpenInvoices openInvoices;
	private final Clock clock;

	OverviewService(OverviewRepository overview, AccountDirectory accounts, OpenInvoices openInvoices, Clock clock) {
		this.overview = overview;
		this.accounts = accounts;
		this.openInvoices = openInvoices;
		this.clock = clock;
	}

	public MonthTotalsResponse monthTotals(YearMonth month) {
		OverviewRepository.MonthTotals totals = overview.monthTotals(month != null ? month : YearMonth.now(clock));
		return new MonthTotalsResponse(totals.income(), totals.expense());
	}

	/**
	 * Totals by category in a period of one kind (card items on the date the basis says), the biggest sum first.
	 * Transfers, adjustments and invoice payments are left out.
	 */
	public List<CategoryTotalResponse> categoryTotals(LocalDate start, LocalDate end, ReportKind kind, ReportBasis basis,
			List<UUID> accountIds, List<UUID> cardIds, List<UUID> tagIds) {
		if (end.isBefore(start)) {
			throw ProblemException.invalid("end", "Escolha um período válido.");
		}
		RowScope scope = new RowScope(start, end, basis, kind, List.of(), false, accountIds, cardIds, tagIds, null, null);
		return overview.categoryTotals(scope).stream()
			.map(t -> new CategoryTotalResponse(t.categoryId(), t.totalCents(), t.count())).toList();
	}

	/** The month's expenses in some categories (and/or without category), card purchases by purchase date. */
	public List<ReportRowResponse> categoryExpenses(YearMonth month, List<UUID> categoryIds, boolean uncategorized) {
		if (categoryIds.isEmpty() && !uncategorized) {
			throw ProblemException.invalid("categoryIds", "Escolha ao menos uma categoria.");
		}
		YearMonth m = month != null ? month : YearMonth.now(clock);
		RowScope scope = RowScope.months(m, m, ReportBasis.PURCHASE).withKind(ReportKind.EXPENSE)
			.withFilters(categoryIds, List.of(), List.of(), null).withUncategorized(uncategorized);
		return overview.items(scope).stream().map(i -> new ReportRowResponse(i.id(), i.description(), i.reportDate(),
			i.date(), i.amountCents(), i.paid(), i.accountId(), i.cardId(), i.installmentNumber(), i.installmentTotal()))
			.toList();
	}

	/**
	 * Unpaid account items (and, for expenses, card invoices still owing), oldest first: everything overdue plus what is
	 * due in the next three months, to the same day.
	 */
	public List<PendingBillResponse> pending(ReportKind kind) {
		LocalDate today = LocalDate.now(clock);
		LocalDate until = today.plusMonths(HORIZON_MONTHS);
		List<PendingBillResponse> items = new ArrayList<>();
		for (OverviewRepository.Pending p : overview.pending(kind, until)) {
			items.add(new PendingBillResponse(PendingKind.TRANSACTION, "t" + p.id(), p.description(), p.date(),
				p.amountCents(), p.categoryId(), null, p.id(), p.date().isBefore(today)));
		}
		if (kind == ReportKind.EXPENSE) {
			Map<UUID, CardRef> cards = new HashMap<>();
			accounts.cards(false).forEach(card -> cards.put(card.id(), card));
			openInvoices.owed(false).stream().filter(i -> !i.dueDate().isAfter(until)).forEach(i -> items.add(
				new PendingBillResponse(PendingKind.INVOICE, "i" + i.cardId() + "-" + i.month(),
					"Fatura " + cards.get(i.cardId()).name().strip(), i.dueDate(), -i.owedCents(), null, i.cardId(), null,
					i.dueDate().isBefore(today))));
		}
		// Stable: on the same day the items come before the invoices, as they were added.
		items.sort(Comparator.comparing(PendingBillResponse::date));
		return items;
	}

}
