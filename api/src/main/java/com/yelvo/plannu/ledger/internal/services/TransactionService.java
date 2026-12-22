package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.accounts.CardRef;
import com.yelvo.plannu.catalog.CategoryLookup;
import com.yelvo.plannu.catalog.TagLookup;
import com.yelvo.plannu.ledger.internal.dto.BulkRequest;
import com.yelvo.plannu.ledger.internal.dto.BulkResponse;
import com.yelvo.plannu.ledger.internal.dto.CreateTransactionRequest;
import com.yelvo.plannu.ledger.internal.dto.DeletedResponse;
import com.yelvo.plannu.ledger.internal.dto.EntryKind;
import com.yelvo.plannu.ledger.internal.dto.InvoicePaymentRequest;
import com.yelvo.plannu.ledger.internal.dto.RepeatMode;
import com.yelvo.plannu.ledger.internal.dto.RepeatRequest;
import com.yelvo.plannu.ledger.internal.dto.Scope;
import com.yelvo.plannu.ledger.internal.dto.SeriesKind;
import com.yelvo.plannu.ledger.internal.dto.TransactionDetailsResponse;
import com.yelvo.plannu.ledger.internal.dto.TransactionFilter;
import com.yelvo.plannu.ledger.internal.dto.TransactionListResponse;
import com.yelvo.plannu.ledger.internal.dto.TransactionPatchRequest;
import com.yelvo.plannu.ledger.internal.dto.TransactionResponse;
import com.yelvo.plannu.ledger.internal.dto.TransactionStatsResponse;
import com.yelvo.plannu.ledger.internal.dto.TransactionStatsResponse;
import com.yelvo.plannu.ledger.internal.dto.DeletedResponse;
import com.yelvo.plannu.ledger.internal.dto.TransactionTotals;
import com.yelvo.plannu.ledger.internal.entities.BudgetRule;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import com.yelvo.plannu.ledger.internal.entities.TransactionTag;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import com.yelvo.plannu.ledger.internal.repositories.TransactionRepository;
import com.yelvo.plannu.ledger.internal.repositories.TransactionSpecs;
import com.yelvo.plannu.ledger.internal.repositories.TransactionTagRepository;
import com.yelvo.plannu.ledger.internal.rules.CardCycle;
import com.yelvo.plannu.ledger.internal.rules.Installments;
import com.yelvo.plannu.ledger.internal.rules.Invoices;
import com.yelvo.plannu.ledger.internal.rules.Periodicity;
import com.yelvo.plannu.planning.BudgetPartLookup;
import com.yelvo.plannu.planning.BudgetPlace;
import com.yelvo.plannu.shared.time.PlausibleDates;
import com.yelvo.plannu.shared.web.ProblemException;
import com.yelvo.plannu.shared.web.ValidationMessages;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Creates, edits and removes transactions: port of createTransaction, updateTransaction, deleteTransaction, setPaid,
 * bulkTransactions and the drawer functions of the old mutations.ts and transactions-repo.ts, including the place of
 * an expense in the budget.
 */
@Service
@Transactional
public class TransactionService {

	private static final String NOT_FOUND = "Lançamento não encontrado.";
	/** Tag links one request may write (rows of a series times tags): a daily series of five years with ten tags fits. */
	static final int MAX_TAG_LINKS = 20_000;

	private final TransactionRepository transactions;
	private final TransactionTagRepository transactionTags;
	private final AccountDirectory accounts;
	private final CategoryLookup categories;
	private final TagLookup tags;
	private final BudgetPartLookup budgetParts;
	private final AttachmentService attachments;
	private final TransactionAssembler assembler;
	private final Clock clock;

	TransactionService(TransactionRepository transactions, TransactionTagRepository transactionTags,
			AccountDirectory accounts, CategoryLookup categories, TagLookup tags, BudgetPartLookup budgetParts,
			AttachmentService attachments, TransactionAssembler assembler, Clock clock) {
		this.transactions = transactions;
		this.transactionTags = transactionTags;
		this.accounts = accounts;
		this.categories = categories;
		this.tags = tags;
		this.budgetParts = budgetParts;
		this.attachments = attachments;
		this.assembler = assembler;
		this.clock = clock;
	}

	// ---- reads

	@Transactional(readOnly = true)
	public TransactionListResponse list(TransactionFilter filter) {
		var categoryIds = filter.categoryIds().isEmpty() ? Set.<UUID>of() : categories.withSubcategories(filter.categoryIds());
		Sort order = Sort.by(Sort.Order.desc("date"), Sort.Order.desc("createdAt"), Sort.Order.desc("id"));
		// Bill payments are left out by the specification itself (see TransactionSpecs), not after the read.
		List<Transaction> rows = transactions.findAll(TransactionSpecs.of(filter, categoryIds), order);
		return new TransactionListResponse(assembler.assemble(rows), totals(rows, filter.accountInView()));
	}

	/** The transactions with these ids, in the order of the list; ids of other workspaces are invisible and so absent. */
	@Transactional(readOnly = true)
	public TransactionListResponse listByIds(List<UUID> ids) {
		List<Transaction> rows = transactions.ofIds(ids.stream().distinct().toList()).stream()
			.sorted(Comparator.comparing((Transaction t) -> t.date).thenComparing(t -> t.createdAt).thenComparing(t -> t.id).reversed())
			.toList();
		return new TransactionListResponse(assembler.assemble(rows), totals(rows, null));
	}

	@Transactional(readOnly = true)
	public TransactionDetailsResponse details(UUID id) {
		Transaction row = find(id);
		UUID previous = null;
		UUID next = null;
		if (row.seriesId != null) {
			List<UUID> ids = transactions.seriesIds(row.seriesId);
			int at = ids.indexOf(id);
			previous = at > 0 ? ids.get(at - 1) : null;
			next = at >= 0 && at < ids.size() - 1 ? ids.get(at + 1) : null;
		}
		return new TransactionDetailsResponse(assembler.assemble(row), previous, next);
	}

	/** Totals bar: transfers count zero except in the statement of a single account, where they have a direction. */
	static TransactionTotals totals(List<Transaction> rows, UUID accountInView) {
		long income = 0;
		long expense = 0;
		long transfers = 0;
		for (Transaction t : rows) {
			if (t.type == TransactionType.TRANSFER) {
				if (accountInView != null) {
					transfers += accountInView.equals(t.accountId) ? -t.amountCents : t.amountCents;
				}
			}
			else if (t.amountCents > 0) {
				income += t.amountCents;
			}
			else {
				expense += t.amountCents;
			}
		}
		return new TransactionTotals(income, expense, transfers, income + expense + transfers);
	}

	// ---- create

	/** Creates a transaction and its installments or fixed occurrences; answers every row created, in order. */
	public List<TransactionResponse> create(CreateTransactionRequest in) {
		RepeatRequest repeat = in.repeat() == null ? RepeatRequest.none() : in.repeat();
		validate(in, repeat);
		int sign = in.kind() == EntryKind.EXPENSE ? -1 : 1;
		boolean installments = repeat.mode() == RepeatMode.INSTALLMENT;
		Periodicity periodicity = repeat.mode() == RepeatMode.NONE ? Periodicity.MONTHLY : repeat.periodicity();
		int count = installments ? repeat.count() : repeat.mode() == RepeatMode.FIXED ? periodicity.fixedHorizon() : 1;
		List<Long> amounts = Installments.amounts(sign * in.amountCents(), count, installments ? repeat.value() : Installments.Value.EACH);
		UUID series = repeat.mode() == RepeatMode.NONE ? null : UUID.randomUUID();
		CardCycle cycle = in.cardId() == null ? null : cycleOf(in.cardId());
		YearMonth dateInvoice = cycle == null ? null : Invoices.monthFor(in.date(), cycle);
		YearMonth firstInvoice = dateInvoice == null ? null
			: in.invoiceMonth() != null ? YearMonth.parse(in.invoiceMonth()) : dateInvoice;
		long invoiceShift = dateInvoice == null ? 0 : ChronoUnit.MONTHS.between(dateInvoice, firstInvoice);
		List<UUID> tagIds = tags.resolve(orEmpty(in.tagIds()), orEmpty(in.newTags()));
		checkTagLinks(count, tagIds);
		// Only an expense counts in the budget; the other kinds ignore the field.
		BudgetPlace place = in.kind() == EntryKind.EXPENSE ? resolvePlace(in.budget()) : null;
		LocalDate today = LocalDate.now(clock);

		List<Transaction> created = new ArrayList<>(count);
		for (int i = 0; i < count; i++) {
			LocalDate date = periodicity.occurrenceDate(in.date(), i);
			Transaction t = new Transaction(TransactionType.valueOf(in.kind().name()), in.description().trim(), amounts.get(i), date);
			// Card installments go to consecutive invoices; fixed card charges follow their own date, moved by the
			// same months as the first one.
			YearMonth invoice = cycle == null ? null
				: installments ? firstInvoice.plusMonths(i) : Invoices.monthFor(date, cycle).plusMonths(invoiceShift);
			t.invoiceMonth = invoice == null ? null : invoice.toString();
			t.paid = cycle != null || (i == 0 ? in.paid() : !date.isAfter(today) && in.paid());
			t.purchaseDate = installments ? in.date() : date;
			t.accountId = in.accountId();
			t.toAccountId = in.kind() == EntryKind.TRANSFER ? in.toAccountId() : null;
			t.cardId = in.cardId();
			t.categoryId = in.categoryId();
			t.placeInBudget(place);
			t.notes = blankToNull(in.notes());
			t.seriesId = series;
			t.seriesKind = repeat.mode() == RepeatMode.NONE ? null : SeriesKind.valueOf(repeat.mode().name());
			t.periodicity = repeat.mode() == RepeatMode.NONE ? null : periodicity;
			t.installmentNumber = series == null ? null : i + 1;
			t.installmentTotal = installments ? count : null;
			created.add(t);
		}
		transactions.saveAll(created);
		for (Transaction t : created) {
			link(t.id, tagIds);
		}
		return assembler.assemble(created);
	}

	private void validate(CreateTransactionRequest in, RepeatRequest repeat) {
		if (!PlausibleDates.accepts(in.date())) {
			throw ProblemException.invalid("date", "Data inválida.");
		}
		if (in.accountId() == null && in.cardId() == null) {
			throw ProblemException.invalid("accountId", "Informe a conta ou o cartão.");
		}
		if (in.accountId() != null && in.cardId() != null) {
			throw ProblemException.invalid("cardId", "Informe apenas a conta ou o cartão.");
		}
		if (in.kind() == EntryKind.TRANSFER) {
			if (in.cardId() != null) {
				throw ProblemException.invalid("cardId", "Transferências saem de uma conta.");
			}
			if (in.toAccountId() == null) {
				throw ProblemException.invalid("toAccountId", "Escolha a conta de destino.");
			}
			if (in.toAccountId().equals(in.accountId())) {
				throw ProblemException.invalid("toAccountId", "Origem e destino precisam ser contas diferentes.");
			}
		}
		if (repeat.mode() != RepeatMode.NONE && repeat.periodicity() == null) {
			throw ProblemException.invalid("repeat.periodicity", ValidationMessages.INVALID_INPUT);
		}
		if (repeat.mode() == RepeatMode.INSTALLMENT && repeat.count() == null) {
			throw ProblemException.invalid("repeat.count", "Parcelas entre 2 e 480.");
		}
		requireAccount(in.accountId(), "accountId");
		if (in.kind() == EntryKind.TRANSFER) {
			requireAccount(in.toAccountId(), "toAccountId");
		}
		requireCategory(in.categoryId());
	}

	// ---- update

	/** Edits one transaction, it and the next ones of its series, or the whole series. Answers every row changed. */
	public List<TransactionResponse> update(UUID id, TransactionPatchRequest patch, Scope scope) {
		Transaction current = find(id);
		if (current.investmentMoveId != null && changesMoney(current, patch)) {
			throw FROM_INVESTMENTS.get();
		}
		// A bill payment belongs to its card and account; changing the origin would detach it from the bill.
		if (current.type == TransactionType.INVOICE_PAYMENT && patch.hasOrigin()) {
			throw ProblemException.conflict("Edite o pagamento pela fatura do cartão.");
		}
		if (patch.description() != null && patch.description().isBlank()) {
			throw ProblemException.invalid("description", "Informe uma descrição.");
		}
		if (patch.date() != null && !PlausibleDates.accepts(patch.date())) {
			throw ProblemException.invalid("date", "Data inválida.");
		}
		if (patch.accountId() != null && patch.cardId() != null) {
			throw ProblemException.invalid("cardId", "Informe apenas a conta ou o cartão.");
		}
		requireAccount(patch.accountId(), "accountId");
		CardCycle newCycle = patch.cardId() == null ? null : cycleOf(patch.cardId());
		// null: absent (stays); present with a null value: cleared.
		boolean setToAccount = patch.toAccountId() != null;
		UUID toAccount = setToAccount ? TransactionPatchRequest.uuid(patch.toAccountId(), "toAccountId") : null;
		requireAccount(toAccount, "toAccountId");
		boolean setCategory = patch.categoryId() != null;
		UUID category = setCategory ? TransactionPatchRequest.uuid(patch.categoryId(), "categoryId") : null;
		requireCategory(category);
		// Only an expense counts in the budget; the other types ignore the field.
		boolean setBudget = patch.budget() != null && current.type == TransactionType.EXPENSE;
		BudgetPlace place = setBudget ? resolvePlace(TransactionPatchRequest.place(patch.budget())) : null;
		boolean setNotes = patch.notes() != null;
		String notes = setNotes ? blankToNull(TransactionPatchRequest.text(patch.notes(), "notes")) : null;
		List<UUID> tagIds = patch.tagIds() != null || patch.newTags() != null
			? tags.resolve(orEmpty(patch.tagIds()), orEmpty(patch.newTags())) : null;
		CardCycle currentCycle = patch.date() != null && current.cardId != null && patch.invoiceMonth() == null
			&& newCycle == null ? cycleOf(current.cardId) : null;

		TransactionType type = current.type;
		long sign = type == TransactionType.EXPENSE || type == TransactionType.INVOICE_PAYMENT ? -1
			: type == TransactionType.ADJUSTMENT ? (current.amountCents < 0 ? -1 : 1) : 1;
		SeriesKind seriesKind = current.seriesKind;

		List<Transaction> targets = scoped(current, scope);
		if (tagIds != null) {
			checkTagLinks(targets.size(), tagIds);
		}
		for (Transaction target : targets) {
			boolean self = target.id.equals(id);
			if (patch.description() != null) {
				target.description = patch.description().trim();
			}
			if (patch.amountCents() != null) {
				target.amountCents = sign * patch.amountCents();
			}
			if (setCategory) {
				target.categoryId = category;
			}
			if (setBudget) {
				target.placeInBudget(place);
			}
			if (setNotes) {
				target.notes = notes;
			}
			if (setToAccount && type == TransactionType.TRANSFER) {
				target.toAccountId = toAccount;
			}
			if (self) {
				if (patch.paid() != null) {
					target.paid = patch.paid();
				}
				if (patch.date() != null) {
					target.date = patch.date();
					if (seriesKind != SeriesKind.INSTALLMENT) {
						target.purchaseDate = patch.date();
					}
				}
			}
			if (patch.accountId() != null) {
				target.accountId = patch.accountId();
				target.cardId = null;
				target.invoiceMonth = null;
			}
			else if (patch.cardId() != null) {
				target.accountId = null;
				target.cardId = patch.cardId();
				target.paid = true;
				target.invoiceMonth = Invoices.monthFor(target.date, newCycle).toString();
			}
			else if (self && currentCycle != null) {
				target.invoiceMonth = Invoices.monthFor(patch.date(), currentCycle).toString();
			}
			if (patch.invoiceMonth() != null && self) {
				target.invoiceMonth = patch.invoiceMonth();
			}
			if (type == TransactionType.TRANSFER && target.accountId != null && target.accountId.equals(target.toAccountId)) {
				throw ProblemException.invalid("toAccountId", "Origem e destino precisam ser contas diferentes.");
			}
			if (tagIds != null) {
				transactionTags.deleteForTransaction(target.id);
				link(target.id, tagIds);
			}
		}
		return assembler.assemble(targets);
	}

	// ---- delete, paid, bulk, duplicate

	/** Removes one transaction, it and the next ones of its series, or the whole series (with their attachments). */
	public DeletedResponse delete(UUID id, Scope scope) {
		List<Transaction> rows = scoped(find(id), scope);
		remove(rows);
		return new DeletedResponse(rows.size());
	}

	/** Every transaction of the workspace, bill payments included, and the oldest date: two aggregates, no rows. */
	@Transactional(readOnly = true)
	public TransactionStatsResponse stats() {
		Object[] row = transactions.countAndOldest().get(0);
		return new TransactionStatsResponse(((Number) row[0]).longValue(), (LocalDate) row[1]);
	}

	public TransactionResponse setPaid(UUID id, boolean paid) {
		Transaction row = find(id);
		if (row.cardId != null) {
			throw ProblemException.conflict("Itens de cartão são pagos pela fatura.");
		}
		if (row.investmentMoveId != null && row.paid != paid) {
			throw FROM_INVESTMENTS.get();
		}
		row.paid = paid;
		return assembler.assemble(row);
	}

	public BulkResponse bulk(BulkRequest request) {
		List<UUID> ids = request.ids().stream().distinct().toList();
		// The lançamentos of an investment are changed through it: a selection that has some of them changes only the others.
		boolean money = request.operation() == BulkRequest.Operation.PAID || request.operation() == BulkRequest.Operation.UNPAID
			|| request.operation() == BulkRequest.Operation.DELETE;
		int count = request.ids().size();
		// One read of the selection, reused by the removal below.
		List<Transaction> loaded = money && !ids.isEmpty() ? transactions.ofIds(ids) : List.of();
		if (money && !ids.isEmpty()) {
			Set<UUID> linked = loaded.stream().filter(t -> t.investmentMoveId != null).map(t -> t.id).collect(Collectors.toSet());
			ids = ids.stream().filter(i -> !linked.contains(i)).toList();
			count = ids.size();
		}
		switch (request.operation()) {
			case PAID, UNPAID -> transactions.setPaidOnAccountRows(ids, request.operation() == BulkRequest.Operation.PAID);
			case SET_CATEGORY -> {
				requireCategory(request.categoryId());
				transactions.setCategory(ids, request.categoryId(), List.of(TransactionType.EXPENSE, TransactionType.INCOME));
			}
			case SET_BUDGET -> {
				BudgetPlace place = resolvePlace(request.budget());
				BudgetRule rule = place == null ? null : place.free() ? BudgetRule.FREE : BudgetRule.PART;
				transactions.setBudget(ids, rule, place == null ? null : place.partId(), TransactionType.EXPENSE);
			}
			case DELETE -> {
				Set<UUID> chosen = Set.copyOf(ids);
				List<Transaction> rows = loaded.stream().filter(t -> chosen.contains(t.id)).toList();
				if (rows.size() != chosen.size()) {
					throw ProblemException.notFound(NOT_FOUND);
				}
				remove(rows);
			}
		}
		return new BulkResponse(count);
	}

	/** Copies one transaction (same date, value, invoice and tags) outside any series. */
	public TransactionResponse duplicate(UUID id) {
		Transaction row = find(id);
		if (row.type == TransactionType.INVOICE_PAYMENT) {
			throw ProblemException.conflict("Pagamentos de fatura não podem ser duplicados.");
		}
		if (row.investmentMoveId != null) {
			throw ProblemException.conflict("Este lançamento veio de Investimentos. Registre um novo movimento por lá.");
		}
		Transaction copy = new Transaction(row.type, row.description, row.amountCents, row.date);
		copy.paid = row.paid;
		copy.accountId = row.accountId;
		copy.toAccountId = row.toAccountId;
		copy.cardId = row.cardId;
		copy.invoiceMonth = row.invoiceMonth;
		copy.categoryId = row.categoryId;
		copy.budgetRule = row.budgetRule;
		copy.budgetPartId = row.budgetPartId;
		copy.notes = row.notes;
		transactions.save(copy);
		link(copy.id, transactionTags.findForTransactions(List.of(id)).stream().map(l -> l.id.tagId()).toList());
		return assembler.assemble(copy);
	}

	/** Edits a bill payment. It stays on its card and bill: the generic update would move it when the date changes. */
	public TransactionResponse updateInvoicePayment(UUID id, InvoicePaymentRequest patch) {
		Transaction row = transactions.findById(id).filter(t -> t.type == TransactionType.INVOICE_PAYMENT)
			.orElseThrow(() -> ProblemException.notFound("Pagamento não encontrado."));
		requireAccount(patch.accountId(), "accountId");
		row.accountId = patch.accountId();
		row.amountCents = -patch.amountCents();
		row.date = patch.date();
		row.purchaseDate = patch.date();
		return assembler.assemble(row);
	}

	/** Removes the transactions a statement import brought, with their attachments. */
	public void removeImported(List<Transaction> rows) {
		remove(rows);
	}

	// ---- helpers

	private static final Supplier<ProblemException> FROM_INVESTMENTS =
		() -> ProblemException.conflict("Este lançamento veio de Investimentos. Altere ou exclua por lá.");

	/** Whether a patch changes the money of a lançamento: the form sends every field, so equal values do not count. */
	private static boolean changesMoney(Transaction row, TransactionPatchRequest patch) {
		return (patch.amountCents() != null && patch.amountCents() != Math.abs(row.amountCents))
			|| (patch.date() != null && !patch.date().equals(row.date))
			|| (patch.paid() != null && patch.paid() != row.paid)
			|| (patch.accountId() != null && !patch.accountId().equals(row.accountId)) || patch.cardId() != null
			|| (patch.toAccountId() != null
				&& !Objects.equals(TransactionPatchRequest.uuid(patch.toAccountId(), "toAccountId"), row.toAccountId));
	}

	private void remove(List<Transaction> rows) {
		if (rows.stream().anyMatch(t -> t.investmentMoveId != null)) {
			throw FROM_INVESTMENTS.get();
		}
		attachments.forgetFilesOf(rows.stream().map(t -> t.id).toList());
		transactions.deleteAll(rows);
	}

	private Transaction find(UUID id) {
		return transactions.findById(id).orElseThrow(() -> ProblemException.notFound(NOT_FOUND));
	}

	/** The rows an edit or a removal touches. */
	private List<Transaction> scoped(Transaction row, Scope scope) {
		if (row.seriesId == null || scope == Scope.ONE) {
			return List.of(row);
		}
		List<Transaction> rows = scope == Scope.ALL
			? transactions.findBySeriesId(row.seriesId)
			: transactions.findSeriesFrom(row.seriesId, row.installmentNumber == null ? 0 : row.installmentNumber, row.date);
		return rows.stream().sorted(Comparator.comparing((Transaction t) -> t.date).thenComparing(t -> t.id)).toList();
	}

	/** Every row of a series carries every tag: rows times tags is what is written, and what a daily series of 250 tags would make explode. */
	private static void checkTagLinks(int rows, List<UUID> tagIds) {
		if ((long) rows * tagIds.size() > MAX_TAG_LINKS) {
			throw ProblemException.invalid("tagIds", "Muitas tags para tantas repetições. Use menos tags ou menos repetições.");
		}
	}

	private void link(UUID transactionId, List<UUID> tagIds) {
		if (!tagIds.isEmpty()) {
			transactionTags.saveAll(tagIds.stream().distinct().map(tag -> new TransactionTag(transactionId, tag)).toList());
		}
	}

	private CardCycle cycleOf(UUID cardId) {
		CardRef card = accounts.findCard(cardId)
			.orElseThrow(() -> ProblemException.invalid("cardId", "Cartão não encontrado."));
		return new CardCycle(card.closingDay(), card.dueDay());
	}

	private void requireAccount(UUID id, String field) {
		if (id != null && !accounts.accountExists(id)) {
			throw ProblemException.invalid(field, "Conta não encontrada.");
		}
	}

	private void requireCategory(UUID id) {
		if (id != null && !categories.exists(id)) {
			throw ProblemException.invalid("categoryId", "Categoria não encontrada.");
		}
	}

	/** The place named by "free" or a part id; null for no place. A part must exist in the workspace. */
	private BudgetPlace resolvePlace(String text) {
		if (text == null) {
			return null;
		}
		BudgetPlace place;
		try {
			place = BudgetPlace.parse(text);
		}
		catch (IllegalArgumentException e) {
			throw ProblemException.invalid("budget", ValidationMessages.INVALID_INPUT);
		}
		if (!place.free() && budgetParts.find(place.partId()).isEmpty()) {
			throw ProblemException.invalid("budget", "Parte do orçamento não encontrada.");
		}
		return place;
	}

	private static <T> List<T> orEmpty(List<T> list) {
		return list == null ? List.of() : list;
	}

	private static String blankToNull(String text) {
		return text == null || text.isBlank() ? null : text.trim();
	}

}
