package com.yelvo.plannu.investments;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * What the investments module needs from the ledger: to post the money of a move as transactions and to take them back.
 * The ledger module implements it: investments declares the need and does not depend on ledger (Dependency Inversion),
 * which depends on investments to follow the transactions that came from a move, so the modules stay acyclic. The
 * transactions it posts are paid, and carry the id of the move: they are only changed through it.
 */
public interface InvestmentPostings {

	/** An income of {@code cents} (positive) in the account: the proventos. Answers the id of the transaction. */
	UUID postIncome(UUID accountId, long cents, LocalDate date, String description, UUID moveId, InvestmentKind kind);

	/** A transfer of {@code cents} (positive) from an account to another. */
	UUID postTransfer(UUID fromAccountId, UUID toAccountId, long cents, LocalDate date, String description, UUID moveId,
			InvestmentKind kind);

	/** A balance adjustment of {@code cents} (signed): the account grows or shrinks and the income of the month does not move. */
	UUID postAdjustment(UUID accountId, long cents, LocalDate date, String description, UUID moveId, InvestmentKind kind);

	/** Removes every transaction of these moves. */
	void removeOfMoves(Collection<UUID> moveIds);

	/**
	 * For each move that has one, the account on the other side of its money: where the money of a sell went, where a buy
	 * came from, where a provento was paid. Moves with no transfer or provento are absent.
	 */
	Map<UUID, UUID> otherSides(Collection<UUID> moveIds);

}
