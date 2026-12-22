package com.yelvo.plannu.demo.internal.rules;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * The example account as plain rows, in the order they can be inserted. No database and no clock here: {@link DemoStory}
 * builds it for a given day and the repository writes it.
 */
public final class Story {

	public record Category(UUID id, String name, String kind, String color, String icon, UUID parentId, String systemKey) {
	}

	public record Tag(UUID id, String name) {
	}

	public record Account(UUID id, String name, String institution, String kind, String color, boolean inTotal, int position) {
	}

	public record Card(UUID id, String name, String institution, String color, long limitCents, int closingDay, int dueDay,
			UUID paymentAccountId, int position) {
	}

	public record Part(UUID id, String name, String icon, String color, String kind, long amountCents, int position) {
	}

	public record Budget(long totalCents, String sinceMonth) {
	}

	public record Reserve(long targetCents, double cdiRate, long monthlyCents, long celebratedCents, LocalDate yieldSince,
			UUID accountId) {
	}

	public record Appointment(UUID id, String title, String location, LocalDate date, String time, String repeat,
			List<LocalDate> done) {
	}

	public record Investment(UUID id, UUID accountId, String assetClass, String name, String symbol, String product,
			String indexKind, Double rate, LocalDate maturity) {
	}

	public record Move(UUID id, UUID investmentId, String kind, LocalDate date, Double quantity, long amountCents) {
	}

	/** One row of the ledger; money is signed cents, as in the table. */
	public static final class Tx {

		public UUID id;
		public String type;
		public String description;
		public long amountCents;
		public LocalDate date;
		public LocalDate purchaseDate;
		public boolean paid = true;
		public UUID accountId;
		public UUID toAccountId;
		public UUID cardId;
		public String invoiceMonth;
		public UUID categoryId;
		public String notes;
		public UUID seriesId;
		public String seriesKind;
		public String periodicity;
		public Integer installmentNumber;
		public Integer installmentTotal;
		public String budgetRule;
		public UUID budgetPartId;
		public String reserveKind;
		public String reserveReason;
		public UUID investmentMoveId;
		public String investmentKind;
		public final List<UUID> tags = new ArrayList<>();

		Tx(String type, String description, long amountCents, LocalDate date) {
			this.type = type;
			this.description = description;
			this.amountCents = amountCents;
			this.date = date;
			this.purchaseDate = date;
		}

	}

	public final List<Category> categories = new ArrayList<>();
	public final List<Tag> tags = new ArrayList<>();
	public final List<Account> accounts = new ArrayList<>();
	public final List<Card> cards = new ArrayList<>();
	public final List<Part> parts = new ArrayList<>();
	public final List<Investment> investments = new ArrayList<>();
	public final List<Move> moves = new ArrayList<>();
	public final List<Tx> transactions = new ArrayList<>();
	public final List<Appointment> appointments = new ArrayList<>();
	public Budget budget;
	public Reserve reserve;
	/** The accounts that hold investments. */
	public final List<UUID> investmentAccounts = new ArrayList<>();

}
