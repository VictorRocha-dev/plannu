package com.yelvo.plannu.accounts;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Looks up accounts and cards of the current workspace for other modules (rows of other workspaces are invisible).
 */
public interface AccountDirectory {

	boolean accountExists(UUID id);

	/** The given accounts that exist (archived or not), by position and name. */
	List<AccountRef> accounts(Collection<UUID> ids);

	/** Active accounts that count in the overall balance ("Saldo Geral"). */
	Set<UUID> idsCountedInTotal();

	Optional<CardRef> findCard(UUID id);

	List<CardRef> cards(boolean includeArchived);

}
