package com.yelvo.plannu.planning;

import java.util.Set;
import java.util.UUID;

/**
 * The accounts linked to the emergency reserve of the current workspace, for modules that must not count their
 * moves as income or spending.
 */
public interface ReserveAccountLookup {

	Set<UUID> accountIds();

}
