package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.ledger.internal.dto.TransactionResponse;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import com.yelvo.plannu.ledger.internal.repositories.TransactionRepository;
import com.yelvo.plannu.planning.BudgetPartLookup;
import com.yelvo.plannu.planning.BudgetPartRef;
import com.yelvo.plannu.planning.BudgetPlace;
import com.yelvo.plannu.planning.ReserveKind;
import com.yelvo.plannu.shared.web.ProblemException;
import com.yelvo.plannu.shared.web.ValidationMessages;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The transactions behind one place of the budget in a month: port of budgetTransactions of the old budget.ts.
 */
@Service
@Transactional(readOnly = true)
public class BudgetTransactionService {

	private static final Pattern MONTH = Pattern.compile("^\\d{4}-(0[1-9]|1[0-2])$");
	static final String NO_PLACE = "none";

	private final TransactionRepository transactions;
	private final BudgetPartLookup parts;
	private final BudgetActivityAdapter activity;
	private final TransactionAssembler assembler;

	BudgetTransactionService(TransactionRepository transactions, BudgetPartLookup parts, BudgetActivityAdapter activity,
			TransactionAssembler assembler) {
		this.transactions = transactions;
		this.parts = parts;
		this.activity = activity;
		this.assembler = assembler;
	}

	/**
	 * Newest first. A saving part also has what went into the reserve. Empty without a budget.
	 *
	 * @param place "free", "none" (the expenses in no part) or the id of a part
	 */
	public List<TransactionResponse> list(String monthText, String place) {
		if (monthText == null || !MONTH.matcher(monthText).matches()) {
			throw ProblemException.invalid("month", "Mês inválido.");
		}
		YearMonth month = YearMonth.parse(monthText);
		BudgetPlace wanted = parse(place);
		if (!parts.hasBudget()) {
			return List.of();
		}
		boolean saving = false;
		if (wanted != null && !wanted.free()) {
			BudgetPartRef part = parts.find(wanted.partId())
				.orElseThrow(() -> ProblemException.notFound("Parte do orçamento não encontrada."));
			saving = part.saving();
		}
		List<Transaction> rows = new ArrayList<>(transactions.spendingRows(month.atDay(1), month.atEndOfMonth(), TransactionType.EXPENSE)
			.stream().filter(t -> Objects.equals(t.budgetPlace(), wanted)).toList());
		if (saving) {
			rows.addAll(transactions.savedRows(month.atDay(1), month.atEndOfMonth(), activity.reserveAccounts(),
				TransactionType.TRANSFER, TransactionType.INCOME, ReserveKind.DEPOSIT));
		}
		rows.sort(Comparator.comparing((Transaction t) -> t.date).thenComparing(t -> t.createdAt).thenComparing(t -> t.id).reversed());
		return assembler.assemble(rows);
	}

	/** Null for "none". */
	private static BudgetPlace parse(String place) {
		if (NO_PLACE.equals(place)) {
			return null;
		}
		try {
			return BudgetPlace.parse(place);
		}
		catch (IllegalArgumentException | NullPointerException e) {
			throw ProblemException.invalid("place", ValidationMessages.INVALID_INPUT);
		}
	}

}
