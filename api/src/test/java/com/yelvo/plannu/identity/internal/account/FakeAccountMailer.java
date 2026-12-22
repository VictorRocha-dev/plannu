package com.yelvo.plannu.identity.internal.account;

import com.yelvo.plannu.identity.internal.mail.AccountMailer;
import com.yelvo.plannu.identity.internal.mail.RenderedMail;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/** Stands in for the mail server: keeps what it was asked to send, and can refuse. */
public class FakeAccountMailer implements AccountMailer {

	public record Sent(String to, RenderedMail mail) {
	}

	public final List<Sent> sent = new CopyOnWriteArrayList<>();
	/** How many of the next calls are refused, like a mail server that is down. */
	public volatile int refuse;
	public volatile boolean enabled = true;

	public void reset() {
		sent.clear();
		refuse = 0;
		enabled = true;
	}

	@Override
	public boolean enabled() {
		return enabled;
	}

	@Override
	public void send(String to, RenderedMail mail) {
		if (refuse > 0) {
			refuse--;
			throw new IllegalStateException("The mail server did not take the e-mail (test)");
		}
		sent.add(new Sent(to, mail));
	}

	public List<Sent> to(String address) {
		return sent.stream().filter(s -> s.to().equalsIgnoreCase(address)).toList();
	}

}
