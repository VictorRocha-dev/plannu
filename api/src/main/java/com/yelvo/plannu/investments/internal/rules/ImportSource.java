package com.yelvo.plannu.investments.internal.rules;

/**
 * Where a row of an import came from: the Movimentação or the Negociação of the B3, or a plain CSV. Each source gets its
 * own prefix in the import key.
 */
public enum ImportSource {
	MOVEMENT("movement", "b3m"), TRADE("trade", "b3t"), CSV("csv", "csv");

	private final String code;
	private final String prefix;

	ImportSource(String code, String prefix) {
		this.code = code;
		this.prefix = prefix;
	}

	/** The name the web used ("movement", "trade", "csv"). */
	public String code() {
		return code;
	}

	public String prefix() {
		return prefix;
	}

}
