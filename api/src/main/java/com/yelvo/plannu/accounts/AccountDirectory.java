package com.yelvo.plannu.accounts;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Looks up accounts and cards of the current workspace for other modules (rows of other workspaces are invisible).
 */
public interface AccountDirectory {

	boolean accountExists(UUID id);

	Optional<CardRef> findCard(UUID id);

	List<CardRef> cards(boolean includeArchived);

}
