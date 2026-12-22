package com.yelvo.plannu.investments.internal.rules;

/**
 * What a row of a file means for the portfolio.
 */
public enum RowKind {
	BUY, SELL, INCOME,
	/** Quantity in or out with no money: bonificação, desdobro, grupamento, fração. */
	ADJUST,
	/** Money for a fraction sold in auction, with no quantity. */
	FRACTION_SALE, TRANSFER, RIGHTS, UPDATE,
	/** Resgate or vencimento of Tesouro and renda fixa: money out. */
	REDEMPTION, IGNORED
}
