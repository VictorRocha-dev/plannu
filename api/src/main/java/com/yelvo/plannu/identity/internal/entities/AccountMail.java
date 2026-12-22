package com.yelvo.plannu.identity.internal.entities;

import java.time.Instant;
import java.util.UUID;

/**
 * An e-mail the account owes the person, published as an event inside the transaction that caused it (so it exists if and only if
 * the change was committed) and sent after the commit. The id is random and is what keeps a retry or a second instance from sending
 * it twice. It carries the address because the person may be gone when it is sent (the "deleted" e-mail); a finished publication
 * is deleted from the registry (spring.modulith.events.completion-mode=delete) and one that never succeeds is dropped after days.
 * Never carries money, a plan or any financial figure.
 *
 * @param date the day the data goes (scheduled), or null
 */
public record AccountMail(UUID id, Kind kind, String email, String name, Instant date) {

	public enum Kind {
		WELCOME, DELETION_SCHEDULED, RESTORED, DELETED
	}

	public static AccountMail welcome(String email, String name) {
		return new AccountMail(UUID.randomUUID(), Kind.WELCOME, email, name, null);
	}

	public static AccountMail deletionScheduled(String email, String name, Instant scheduledFor) {
		return new AccountMail(UUID.randomUUID(), Kind.DELETION_SCHEDULED, email, name, scheduledFor);
	}

	public static AccountMail restored(String email, String name) {
		return new AccountMail(UUID.randomUUID(), Kind.RESTORED, email, name, null);
	}

	public static AccountMail deleted(String email, String name) {
		return new AccountMail(UUID.randomUUID(), Kind.DELETED, email, name, null);
	}

}
