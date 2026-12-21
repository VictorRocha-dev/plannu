package com.yelvo.plannu.reports.internal.services;

import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.reports.OpenInvoice;
import com.yelvo.plannu.reports.OpenInvoices;
import com.yelvo.plannu.reports.internal.dto.FlowRowResponse;
import com.yelvo.plannu.reports.internal.dto.Granularity;
import com.yelvo.plannu.reports.internal.repositories.CashFlowRepository;
import com.yelvo.plannu.reports.internal.rules.FlowRows;
import com.yelvo.plannu.reports.internal.rules.FlowRows.Sums;
import com.yelvo.plannu.reports.internal.rules.ReportPeriods;
import com.yelvo.plannu.reports.internal.rules.ReportPeriods.Period;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Fluxo de caixa and the report of one account: port of cashFlow (web/src/server/reports.ts) and flowRows. Cash
 * movements of a range of months and the balance before it. Card purchases only count when their invoice is paid.
 * Over all accounts, transfers cancel out and are left out; for one account, they are money in or out. With
 * {@code includeUnpaid}, pending items count on their date and open card invoices on their due date.
 */
@Service
@Transactional(readOnly = true)
public class CashFlowService {

	private final CashFlowRepository flows;
	private final AccountDirectory accounts;
	private final OpenInvoices openInvoices;
	private final Clock clock;

	CashFlowService(CashFlowRepository flows, AccountDirectory accounts, OpenInvoices openInvoices, Clock clock) {
		this.flows = flows;
		this.accounts = accounts;
		this.openInvoices = openInvoices;
		this.clock = clock;
	}

	public List<FlowRowResponse> flow(YearMonth month, Granularity granularity, UUID account, boolean includeUnpaid) {
		if (account != null && !accounts.accountExists(account)) {
			throw ProblemException.notFound("Conta não encontrada.");
		}
		List<Period> periods = ReportPeriods.of(granularity, month != null ? month : YearMonth.now(clock));
		LocalDate start = periods.get(0).start();
		LocalDate end = periods.get(periods.size() - 1).end();
		long opening = flows.opening(account, includeUnpaid, start, end);
		Map<Integer, Sums> byPeriod = flows.sums(account, includeUnpaid, start, end, periods);
		List<Sums> sums = new ArrayList<>(periods.size());
		for (int i = 0; i < periods.size(); i++) {
			sums.add(byPeriod.getOrDefault(i, Sums.NONE));
		}
		if (includeUnpaid) {
			opening += addOpenInvoices(account, periods, start, end, sums);
		}
		return FlowRows.of(periods, sums, opening).stream()
			.map(r -> new FlowRowResponse(r.key(), r.label(), r.income(), r.expense(), r.result(), r.balance())).toList();
	}

	/**
	 * What is still owed on each active card's invoice, on its due date (from the card's payment account). The ones
	 * after the range are left out; the ones before it are part of the opening balance (returned). Money out only.
	 */
	private long addOpenInvoices(UUID account, List<Period> periods, LocalDate start, LocalDate end, List<Sums> sums) {
		Set<UUID> paidFromAccount = account == null ? null : flows.cardsPaidFrom(account);
		long before = 0;
		for (OpenInvoice invoice : openInvoices.owed(false)) {
			if (paidFromAccount != null && !paidFromAccount.contains(invoice.cardId()) || invoice.dueDate().isAfter(end)) {
				continue;
			}
			if (invoice.dueDate().isBefore(start)) {
				before -= invoice.owedCents();
				continue;
			}
			for (int i = 0; i < periods.size(); i++) {
				if (!invoice.dueDate().isBefore(periods.get(i).start()) && !invoice.dueDate().isAfter(periods.get(i).end())) {
					sums.set(i, sums.get(i).plus(new Sums(0, -invoice.owedCents(), 0)));
					break;
				}
			}
		}
		return before;
	}

}
