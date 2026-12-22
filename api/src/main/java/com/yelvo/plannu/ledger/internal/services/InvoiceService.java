package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.accounts.CardRef;
import com.yelvo.plannu.catalog.SystemCategories;
import com.yelvo.plannu.catalog.SystemCategory;
import com.yelvo.plannu.ledger.internal.dto.CardSummaryResponse;
import com.yelvo.plannu.ledger.internal.dto.InvoicePaymentRequest;
import com.yelvo.plannu.ledger.internal.dto.InvoiceResponse;
import com.yelvo.plannu.ledger.internal.dto.SeriesKind;
import com.yelvo.plannu.ledger.internal.dto.TransactionResponse;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import com.yelvo.plannu.ledger.internal.repositories.TransactionRepository;
import com.yelvo.plannu.ledger.internal.rules.CardCycle;
import com.yelvo.plannu.ledger.internal.rules.Invoices;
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
 * Card invoices: port of cardInvoices, cardSummary(ies), invoiceItems and payInvoice. An invoice is named by the
 * month it is due and is not stored: it is the sum of the card's items in that month.
 */
@Service
@Transactional
public class InvoiceService {

	private static final String CARD_NOT_FOUND = "Cartão não encontrado.";

	private final TransactionRepository transactions;
	private final AccountDirectory accounts;
	private final SystemCategories systemCategories;
	private final TransactionAssembler assembler;
	private final Clock clock;

	InvoiceService(TransactionRepository transactions, AccountDirectory accounts, SystemCategories systemCategories,
			TransactionAssembler assembler, Clock clock) {
		this.transactions = transactions;
		this.accounts = accounts;
		this.systemCategories = systemCategories;
		this.assembler = assembler;
		this.clock = clock;
	}

	@Transactional(readOnly = true)
	public List<InvoiceResponse> invoices(UUID cardId) {
		return invoicesOf(card(cardId), LocalDate.now(clock));
	}

	/** The items of one invoice: purchases newest first, bill payments last. */
	@Transactional(readOnly = true)
	public List<TransactionResponse> items(UUID cardId, YearMonth month) {
		card(cardId);
		List<Transaction> rows = new ArrayList<>(transactions.findByCardIdAndInvoiceMonth(cardId, month.toString()));
		rows.sort(Comparator.comparing((Transaction t) -> t.type == TransactionType.INVOICE_PAYMENT)
			.thenComparing(Comparator.comparing((Transaction t) -> t.date).reversed())
			.thenComparing(Comparator.comparing((Transaction t) -> t.createdAt).reversed())
			.thenComparing(Comparator.comparing((Transaction t) -> t.id).reversed()));
		return assembler.assemble(rows);
	}

	/** Current invoice and available limit of every active card, in a fixed number of reads whatever the number of cards. */
	@Transactional(readOnly = true)
	public List<CardSummaryResponse> summaries() {
		LocalDate today = LocalDate.now(clock);
		List<CardRef> cards = accounts.cards(false);
		if (cards.isEmpty()) {
			return List.of();
		}
		List<UUID> ids = cards.stream().map(CardRef::id).toList();
		Map<UUID, List<Object[]>> rowsByCard = new HashMap<>();
		transactions.invoiceTotalsOfCards(ids, TransactionType.INVOICE_PAYMENT)
			.forEach(row -> rowsByCard.computeIfAbsent((UUID) row[0], k -> new ArrayList<>()).add(new Object[] {row[1], row[2], row[3]}));
		Map<UUID, Map<String, Long>> owedByCard = new HashMap<>();
		transactions.owedByInvoiceOfCards(ids, TransactionType.INVOICE_PAYMENT, SeriesKind.FIXED)
			.forEach(row -> owedByCard.computeIfAbsent((UUID) row[0], k -> new HashMap<>()).put((String) row[1], ((Number) row[2]).longValue()));
		return cards.stream().map(card -> summary(card, invoicesFrom(card, rowsByCard.getOrDefault(card.id(), List.of()), today),
			owedByCard.getOrDefault(card.id(), Map.of()), today)).toList();
	}

	/** Pays (part of) a card invoice from an account: an INVOICE_PAYMENT row on both. */
	public TransactionResponse pay(UUID cardId, YearMonth month, InvoicePaymentRequest request) {
		card(cardId);
		if (!accounts.accountExists(request.accountId())) {
			throw ProblemException.invalid("accountId", "Conta não encontrada.");
		}
		Transaction payment = new Transaction(TransactionType.INVOICE_PAYMENT, "Pagamento de fatura",
			-request.amountCents(), request.date());
		payment.paid = true;
		payment.accountId = request.accountId();
		payment.cardId = cardId;
		payment.invoiceMonth = month.toString();
		payment.categoryId = systemCategories.idOf(SystemCategory.INVOICE_PAYMENT);
		return assembler.assemble(transactions.save(payment));
	}

	private CardRef card(UUID cardId) {
		return accounts.findCard(cardId).orElseThrow(() -> ProblemException.notFound(CARD_NOT_FOUND));
	}

	private static CardCycle cycle(CardRef card) {
		return new CardCycle(card.closingDay(), card.dueDay());
	}

	/** The invoice of one month for every card, archived ones included (their bills are still due), in one read (the carried balance needs each card's whole history). */
	@Transactional(readOnly = true)
	public List<InvoiceResponse> invoicesOfMonth(YearMonth month) {
		List<CardRef> cards = accounts.cards(true);
		if (cards.isEmpty()) {
			return List.of();
		}
		Map<UUID, List<Object[]>> rowsByCard = new HashMap<>();
		transactions.invoiceTotalsOfCards(cards.stream().map(CardRef::id).toList(), TransactionType.INVOICE_PAYMENT)
			.forEach(row -> rowsByCard.computeIfAbsent((UUID) row[0], k -> new ArrayList<>())
				.add(new Object[] {row[1], row[2], row[3]}));
		LocalDate today = LocalDate.now(clock);
		List<InvoiceResponse> out = new ArrayList<>();
		for (CardRef card : cards) {
			invoicesFrom(card, rowsByCard.getOrDefault(card.id(), List.of()), today).stream()
				.filter(i -> i.month().equals(month.toString())).forEach(out::add);
		}
		return out;
	}

	public List<InvoiceResponse> invoicesOf(CardRef card, LocalDate today) {
		return invoicesFrom(card, transactions.invoiceTotals(card.id(), TransactionType.INVOICE_PAYMENT), today);
	}

	private List<InvoiceResponse> invoicesFrom(CardRef card, List<Object[]> rows, LocalDate today) {
		CardCycle cycle = cycle(card);
		// A partially paid (or overpaid) invoice carries the difference into the next one ("saldo anterior").
		// The invoice that passed its balance on counts as settled (paidCents covers the moved part).
		List<InvoiceResponse> out = new ArrayList<>(rows.size());
		long carry = 0;
		for (int i = 0; i < rows.size(); i++) {
			YearMonth month = YearMonth.parse((String) rows.get(i)[0]);
			long purchases = ((Number) rows.get(i)[1]).longValue();
			long paid = ((Number) rows.get(i)[2]).longValue();
			long carried = carry;
			long total = purchases + carried;
			boolean hasNext = i < rows.size() - 1;
			carry = hasNext && paid != 0 ? total + paid : 0;
			long settled = paid - carry;
			out.add(new InvoiceResponse(card.id(), month.toString(), total, carried, settled, -carry,
				Invoices.closingDate(month, cycle), Invoices.dueDate(month, cycle),
				Invoices.status(month, cycle, total, settled, today)));
		}
		return out;
	}

	private CardSummaryResponse summary(CardRef card, List<InvoiceResponse> bills, Map<String, Long> owedByMonth, LocalDate today) {
		YearMonth current = Invoices.monthFor(today, cycle(card));
		// The oldest invoice still owing counts as "current" (e.g. closed but unpaid).
		YearMonth shown = bills.stream()
			.filter(i -> YearMonth.parse(i.month()).compareTo(current) <= 0 && -i.totalCents() - i.paidCents() > 0)
			.map(i -> YearMonth.parse(i.month())).findFirst().orElse(current);
		InvoiceResponse invoice = bills.stream().filter(i -> i.month().equals(shown.toString())).findFirst().orElse(null);
		// Limit in use: what is still owed up to the current invoice plus future installments.
		long future = owedByMonth.entrySet().stream().filter(e -> e.getKey().compareTo(current.toString()) > 0)
			.mapToLong(Map.Entry::getValue).sum();
		long used = future + bills.stream().filter(i -> YearMonth.parse(i.month()).compareTo(current) <= 0)
			.mapToLong(i -> Math.max(0, -i.totalCents() - i.paidCents())).sum();
		return new CardSummaryResponse(card.id(), card.name(), card.limitCents(), card.closingDay(), card.dueDay(),
			shown.toString(), invoice == null ? 0 : invoice.totalCents(), invoice == null ? 0 : invoice.paidCents(),
			card.limitCents() - used);
	}

}
