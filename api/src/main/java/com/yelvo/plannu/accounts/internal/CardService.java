package com.yelvo.plannu.accounts.internal;

import com.yelvo.plannu.shared.web.ProblemException;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
class CardService {

	private static final String NOT_FOUND = "Cartão não encontrado.";

	private final CardRepository cards;
	private final AccountService accounts;

	CardService(CardRepository cards, AccountService accounts) {
		this.cards = cards;
		this.accounts = accounts;
	}

	List<CardResponse> list(boolean includeArchived) {
		return cards.list(includeArchived).stream().map(CardResponse::from).toList();
	}

	CardResponse get(UUID id) {
		return CardResponse.from(find(id));
	}

	CardResponse create(CardRequest request) {
		Card card = new Card(cards.nextPosition());
		apply(card, request);
		return CardResponse.from(cards.save(card));
	}

	CardResponse update(UUID id, CardRequest request) {
		Card card = find(id);
		apply(card, request);
		return CardResponse.from(card);
	}

	CardResponse archive(UUID id, boolean archived) {
		Card card = find(id);
		card.archived = archived;
		return CardResponse.from(card);
	}

	// TODO(phase 3): a delete is not offered, as before; the invoices of a card (cardInvoices, cardSummaries in
	// repo.ts) need transactions and come with them.

	private void apply(Card card, CardRequest request) {
		UUID payer = request.paymentAccountId();
		if (payer != null && !accounts.exists(payer)) {
			throw ProblemException.invalid("paymentAccountId", "Conta de pagamento não encontrada.");
		}
		card.name = request.name().trim();
		card.institution = request.institution();
		card.color = request.color();
		card.limitCents = request.limitCents();
		card.closingDay = request.closingDay();
		card.dueDay = request.dueDay();
		card.paymentAccountId = payer;
	}

	private Card find(UUID id) {
		return cards.findById(id).orElseThrow(() -> ProblemException.notFound(NOT_FOUND));
	}

}
