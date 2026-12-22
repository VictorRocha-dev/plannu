package com.yelvo.plannu.accounts.internal.services;

import com.yelvo.plannu.accounts.AccountOpening;
import com.yelvo.plannu.accounts.internal.dto.AccountRequest;
import com.yelvo.plannu.accounts.internal.entities.AccountKind;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@Transactional
class AccountOpeningImpl implements AccountOpening {

	private final AccountService accounts;

	AccountOpeningImpl(AccountService accounts) {
		this.accounts = accounts;
	}

	@Override
	public UUID open(String name, String institution, String color, boolean includeInTotal, long openingBalanceCents) {
		return accounts.create(new AccountRequest(name, institution, AccountKind.OTHER, color, includeInTotal,
			openingBalanceCents)).id();
	}

	@Override
	public UUID openForInvestments(String name, String institution, String color) {
		return accounts.create(new AccountRequest(name, institution, AccountKind.INVESTMENT, color, false, null)).id();
	}

}
