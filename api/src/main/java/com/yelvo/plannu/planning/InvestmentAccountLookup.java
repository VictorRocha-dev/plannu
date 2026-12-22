package com.yelvo.plannu.planning;

import java.util.UUID;

/**
 * Whether an account of the current workspace holds investments: the same money would count as reserve and as
 * investment. The investments module implements it: planning declares the need and does not depend on investments
 * (Dependency Inversion), which depends on planning to keep the reserve accounts out of its own list.
 */
public interface InvestmentAccountLookup {

	boolean isInvestmentAccount(UUID accountId);

}
