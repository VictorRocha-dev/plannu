package com.yelvo.plannu.identity.internal.mail;

/** Used when no SMTP host is set: the account works the same, only no e-mail leaves. */
public class DisabledAccountMailer implements AccountMailer {

	@Override
	public boolean enabled() {
		return false;
	}

	@Override
	public void send(String to, RenderedMail mail) {
		throw new IllegalStateException("No mail server is configured");
	}

}
