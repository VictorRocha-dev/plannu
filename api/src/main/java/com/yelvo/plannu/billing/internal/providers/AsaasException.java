package com.yelvo.plannu.billing.internal.providers;

import java.util.List;

/**
 * The payment provider did not do what was asked. The message never carries a CPF, a CNPJ or a card number: any number that looks like one
 * is masked, so a caller that logs the error cannot leak the payer's document.
 */
public class AsaasException extends RuntimeException {

	public enum Kind {
		/** No API key (or no usable host): payments are not set up on this server. */
		CONFIG,
		TIMEOUT,
		NETWORK,
		/** Asaas answered with an error status. */
		HTTP,
		/** Asaas answered something that is not what it promises. */
		RESPONSE
	}

	private final Kind kind;
	private final int status;
	private final List<String> codes;

	public AsaasException(Kind kind, String message) {
		this(kind, message, 0, List.of(), null);
	}

	public AsaasException(Kind kind, String message, int status, List<String> codes, Throwable cause) {
		super(maskDocuments(message), cause);
		this.kind = kind;
		this.status = status;
		this.codes = codes;
	}

	public Kind kind() {
		return kind;
	}

	/** The HTTP status of an HTTP error, 0 for the other kinds. */
	public int status() {
		return status;
	}

	/** The codes of Asaas' {@code errors[].code}. */
	public List<String> codes() {
		return codes;
	}

	/** Masks CPF (11 digits) and CNPJ (14 digits), formatted or not, and anything that looks like a card number (13 to 19 digits). */
	static String maskDocuments(String text) {
		return text.replaceAll("\\b(?:\\d[ -]?){13,19}\\b", "***").replaceAll("\\d{2}\\.?\\d{3}\\.?\\d{3}/?\\d{4}-?\\d{2}|\\d{3}\\.?\\d{3}\\.?\\d{3}-?\\d{2}", "***");
	}

}
