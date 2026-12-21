package com.yelvo.plannu.accounts.internal.services;

import com.yelvo.plannu.accounts.internal.dto.CardRequest;
import com.yelvo.plannu.accounts.internal.dto.CardResponse;
import com.yelvo.plannu.accounts.internal.entities.Card;
import com.yelvo.plannu.accounts.internal.repositories.CardRepository;
import com.yelvo.plannu.shared.web.ProblemException;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class CardService {

	private static final String NOT_FOUND = "Cartão não encontrado.";

	private final CardRepository cards;
	private final AccountService accounts;

	CardService(CardRepository cards, AccountService accounts) {
		this.cards = cards;
		this.accounts = accounts;
	}

	public List<CardResponse> list(boolean includeArchived) {
		return cards.list(includeArchived).stream().map(CardResponse::from).toList();
	}

	public CardResponse get(UUID id) {
		return CardResponse.from(find(id));
	}

	public CardResponse create(CardRequest request) {
		Card card = new Card(cards.nextPosition());
		apply(card, request);
		return CardResponse.from(cards.save(card));
	}

	public CardResponse update(UUID id, CardRequest request) {
		Card card = find(id);
		apply(card, request);
		return CardResponse.from(card);
	}

	public CardResponse archive(UUID id, boolean archived) {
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
