package com.yelvo.plannu.identity.internal.mail;

/** An e-mail ready to send: the subject and the two bodies. */
public record RenderedMail(String subject, String html, String text) {
}
