package com.yelvo.plannu.investments.internal.services;

import com.yelvo.plannu.accounts.AccountHoldings;
import com.yelvo.plannu.investments.internal.repositories.InvestmentAccountRepository;
import com.yelvo.plannu.investments.internal.repositories.InvestmentRepository;
import com.yelvo.plannu.planning.InvestmentAccountLookup;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Answers what accounts and planning ask about the investments, through the interfaces they declared.
 */
@Component
@Transactional(readOnly = true)
class InvestmentLookups implements AccountHoldings, InvestmentAccountLookup {

	private final InvestmentRepository investments;
	private final InvestmentAccountRepository links;

	InvestmentLookups(InvestmentRepository investments, InvestmentAccountRepository links) {
		this.investments = investments;
		this.links = links;
	}

	@Override
	public boolean holdsInvestments(UUID accountId) {
		return investments.existsByAccountId(accountId);
	}

	@Override
	public boolean isInvestmentAccount(UUID accountId) {
		return links.existsByAccountId(accountId);
	}

}
