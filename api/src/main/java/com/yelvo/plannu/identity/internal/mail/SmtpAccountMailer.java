package com.yelvo.plannu.identity.internal.mail;

import jakarta.mail.internet.MimeMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;

/** Sends through the SMTP server of {@code spring.mail.*} (Mailpit in development). */
public class SmtpAccountMailer implements AccountMailer {

	private final JavaMailSender sender;
	private final String from;

	public SmtpAccountMailer(JavaMailSender sender, String from) {
		this.sender = sender;
		this.from = from;
	}

	@Override
	public boolean enabled() {
		return true;
	}

	@Override
	public void send(String to, RenderedMail mail) {
		try {
			MimeMessage message = sender.createMimeMessage();
			MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
			helper.setFrom(from);
			helper.setTo(to);
			helper.setSubject(mail.subject());
			helper.setText(mail.text(), mail.html());
			sender.send(message);
		}
		catch (jakarta.mail.MessagingException | org.springframework.mail.MailException e) {
			// The message of a mail exception can hold the address: only its kind goes up.
			throw new IllegalStateException("The mail server did not take the e-mail (" + e.getClass().getSimpleName() + ")");
		}
	}

}
