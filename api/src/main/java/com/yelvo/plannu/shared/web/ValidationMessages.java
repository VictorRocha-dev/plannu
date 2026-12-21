package com.yelvo.plannu.shared.web;

/**
 * Texts shown to people by the web app (the same ones the old server actions used). Compile-time constants so
 * they can be used in validation annotations.
 */
public final class ValidationMessages {

	/** What the old actions answered to any malformed input. */
	public static final String INVALID_INPUT = "Dados inválidos. Confira os campos e tente de novo.";

	private ValidationMessages() {
	}

}
