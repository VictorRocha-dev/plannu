package com.yelvo.plannu.catalog;

/**
 * Categories every workspace has and the application relies on: they cannot be edited, archived or deleted.
 */
public enum SystemCategory {

	TRANSFER("transfer", "Transferências", "SYSTEM", "129e3f", "transfer"),
	INVOICE_PAYMENT("invoice_payment", "Pagamento de fatura", "SYSTEM", "64748b", "card"),
	ADJUSTMENT_OUT("adjustment_out", "Ajustes de saldo", "EXPENSE", "9ca3af", "adjust"),
	ADJUSTMENT_IN("adjustment_in", "Ajustes de saldo (entrada)", "INCOME", "9ca3af", "adjust");

	private final String key;
	private final String displayName;
	private final String kind;
	private final String color;
	private final String icon;

	SystemCategory(String key, String displayName, String kind, String color, String icon) {
		this.key = key;
		this.displayName = displayName;
		this.kind = kind;
		this.color = color;
		this.icon = icon;
	}

	/** Stable identifier stored in categories.system_key. */
	public String key() {
		return key;
	}

	public String displayName() {
		return displayName;
	}

	/** EXPENSE, INCOME or SYSTEM, as stored in categories.kind. */
	public String kind() {
		return kind;
	}

	public String color() {
		return color;
	}

	public String icon() {
		return icon;
	}

}
