package com.yelvo.plannu.accounts.internal.services;

import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.accounts.CardRef;
import com.yelvo.plannu.accounts.internal.entities.Card;
import com.yelvo.plannu.accounts.internal.repositories.AccountRepository;
import com.yelvo.plannu.accounts.internal.repositories.CardRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@Transactional(readOnly = true)
class AccountDirectoryImpl implements AccountDirectory {

	private final AccountRepository accounts;
	private final CardRepository cards;

	AccountDirectoryImpl(AccountRepository accounts, CardRepository cards) {
		this.accounts = accounts;
		this.cards = cards;
	}

	@Override
	public boolean accountExists(UUID id) {
		return accounts.existsById(id);
	}

	@Override
	public Optional<CardRef> findCard(UUID id) {
		return cards.findById(id).map(AccountDirectoryImpl::ref);
	}

	@Override
	public List<CardRef> cards(boolean includeArchived) {
		return cards.list(includeArchived).stream().map(AccountDirectoryImpl::ref).toList();
	}

	private static CardRef ref(Card card) {
		return new CardRef(card.id, card.name, card.limitCents, card.closingDay, card.dueDay, card.archived);
	}

}
