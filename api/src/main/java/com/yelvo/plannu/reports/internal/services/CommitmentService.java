package com.yelvo.plannu.reports.internal.services;

import com.yelvo.plannu.reports.OpenInvoices;
import com.yelvo.plannu.reports.internal.dto.CommitmentMonthResponse;
import com.yelvo.plannu.reports.internal.dto.CommitmentsResponse;
import com.yelvo.plannu.reports.internal.dto.FixedExpenseResponse;
import com.yelvo.plannu.reports.internal.dto.InstallmentPlanResponse;
import com.yelvo.plannu.reports.internal.repositories.CommitmentRepository;
import com.yelvo.plannu.reports.internal.repositories.CommitmentRepository.BillKey;
import com.yelvo.plannu.reports.internal.repositories.CommitmentRepository.MonthSums;
import com.yelvo.plannu.reports.internal.repositories.CommitmentRepository.Next;
import com.yelvo.plannu.reports.internal.rules.Ordering;
import java.time.Clock;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Compromissos: installments and fixed expenses already entered from a month on, over 12 months: port of commitments
 * of web/src/domain/report-insights.ts. The months sum everything; what is left of a plan and the next date of a fixed
 * expense skip what is settled (an account item that is paid, a card item whose invoice is paid).
 */
@Service
@Transactional(readOnly = true)
public class CommitmentService {

	static final int MONTHS = 12;

	private final CommitmentRepository commitments;
	private final OpenInvoices openInvoices;
	private final Clock clock;

	CommitmentService(CommitmentRepository commitments, OpenInvoices openInvoices, Clock clock) {
		this.commitments = commitments;
		this.openInvoices = openInvoices;
		this.clock = clock;
	}

	public CommitmentsResponse commitments(YearMonth month) {
		YearMonth from = month != null ? month : YearMonth.now(clock);
		// Invoices of archived cards too: their items are still on the list until the invoice is paid.
		List<BillKey> open = openInvoices.owed(true).stream().map(i -> new BillKey(i.cardId(), i.month())).toList();
		Map<YearMonth, MonthSums> sums = commitments.months(from, from.plusMonths(MONTHS - 1)).stream()
			.collect(Collectors.toMap(MonthSums::month, Function.identity()));
		List<CommitmentMonthResponse> months = IntStream.range(0, MONTHS).mapToObj(i -> {
			YearMonth m = from.plusMonths(i);
			MonthSums s = sums.getOrDefault(m, new MonthSums(m, 0, 0, 0));
			return new CommitmentMonthResponse(m.toString(), s.installments(), s.fixed(), s.installments() + s.fixed(), s.income());
		}).toList();

		Comparator<String> text = Ordering.text();
		List<InstallmentPlanResponse> plans = commitments.next(from, "INSTALLMENT", open).stream()
			.map(n -> new InstallmentPlanResponse(n.key(), n.description(), n.categoryId(), n.accountId(), n.cardId(),
				-n.amountCents(), n.number(), n.total(), n.left(), n.owedCents(), YearMonth.from(n.lastDate()).toString()))
			.sorted(Comparator.comparing(InstallmentPlanResponse::lastMonth)
				.thenComparing(Comparator.comparingLong(InstallmentPlanResponse::owedCents).reversed())
				.thenComparing(InstallmentPlanResponse::description, text))
			.toList();
		List<FixedExpenseResponse> fixed = commitments.next(from, "FIXED", open).stream()
			.map((Next n) -> new FixedExpenseResponse(n.key(), n.description(), n.categoryId(), n.accountId(), n.cardId(),
				-n.amountCents(), n.date()))
			.sorted(Comparator.comparingLong(FixedExpenseResponse::amountCents).reversed()
				.thenComparing(FixedExpenseResponse::description, text))
			.toList();
		return new CommitmentsResponse(months, plans, fixed);
	}

}
