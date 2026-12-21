package com.yelvo.plannu.planning.internal.services;

import com.yelvo.plannu.planning.ReserveAccountLookup;
import com.yelvo.plannu.planning.internal.repositories.ReserveAccountRepository;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Depends on the repository only, so the ledger services that call it do not form a cycle with the reserve service.
 */
@Component
@Transactional(readOnly = true)
class ReserveAccountLookupImpl implements ReserveAccountLookup {

	private final ReserveAccountRepository reserveAccounts;

	ReserveAccountLookupImpl(ReserveAccountRepository reserveAccounts) {
		this.reserveAccounts = reserveAccounts;
	}

	@Override
	public Set<UUID> accountIds() {
		return Set.copyOf(reserveAccounts.accountIds());
	}

}
