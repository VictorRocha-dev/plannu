package com.yelvo.plannu.identity.internal.mail;

/** Hands an e-mail to the mail server. */
public interface AccountMailer {

	/** False when no mail server is configured: nothing is sent and nothing fails. */
	boolean enabled();

	/** @throws RuntimeException when the server did not take it (it will be tried again) */
	void send(String to, RenderedMail mail);

}
