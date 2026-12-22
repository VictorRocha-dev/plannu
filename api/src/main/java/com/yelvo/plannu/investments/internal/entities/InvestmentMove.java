package com.yelvo.plannu.investments.internal.entities;

import com.yelvo.plannu.investments.internal.rules.Move;
import com.yelvo.plannu.investments.internal.rules.MoveKind;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * One thing that happened to an investment: a buy, a sell, a provento or the value informed by hand.
 */
@Entity
@Table(name = "investment_moves")
public class InvestmentMove {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	/** The order the moves were typed in, given by the database: rows of the same day count in it. */
	@Column(insertable = false, updatable = false)
	public Long seq;

	public UUID investmentId;

	@Enumerated(EnumType.STRING)
	public MoveKind kind;

	public LocalDate date;

	public Double quantity;

	public long amountCents;

	public boolean closes;

	public Long costOutCents;

	public UUID importBatchId;

	public String importKey;

	public Instant createdAt = Instant.now();

	protected InvestmentMove() {
	}

	public InvestmentMove(UUID investmentId, MoveKind kind, LocalDate date, Double quantity, long amountCents, boolean closes) {
		this.investmentId = investmentId;
		this.kind = kind;
		this.date = date;
		this.quantity = quantity;
		this.amountCents = amountCents;
		this.closes = closes;
	}

	public Move toMove() {
		return new Move(kind, date, quantity, amountCents, closes, costOutCents);
	}

}
