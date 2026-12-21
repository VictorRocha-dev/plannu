package com.yelvo.plannu.catalog;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * How many transactions carry each tag. Implemented by the ledger module (see AccountActivity).
 */
public interface TagUsage {

	/** Tags without any transaction are absent from the map. */
	Map<UUID, Long> counts(Collection<UUID> tagIds);

}
