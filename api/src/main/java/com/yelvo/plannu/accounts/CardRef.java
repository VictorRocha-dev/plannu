package com.yelvo.plannu.accounts;

import java.util.UUID;

/**
 * A credit card as other modules see it.
 */
public record CardRef(UUID id, String name, long limitCents, int closingDay, int dueDay, boolean archived) {
}
