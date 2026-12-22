package com.yelvo.plannu.investments.internal.rules;

/**
 * Credito / Compra = IN, Debito / Venda = OUT.
 */
public enum Direction {
	IN, OUT;

	/** "in" or "out", as the keys of the rows have always written it. */
	public String code() {
		return name().toLowerCase(java.util.Locale.ROOT);
	}

}
