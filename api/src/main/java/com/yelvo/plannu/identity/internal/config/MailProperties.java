package com.yelvo.plannu.identity.internal.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The settings of {@code plannu.mail.*}: how the account e-mails look and how a failed one is retried. The SMTP server itself is
 * {@code spring.mail.*}; without a host no e-mail is sent and nothing fails.
 *
 * @param from the sender, like {@code Plannu <no-reply@plannu.app>}
 * @param appUrl where the button of an e-mail leads (the web app)
 * @param logoUrl the logo of the header; empty shows the name in text (no image is requested, nothing can be tracked)
 * @param retryInterval pause between two runs that send again what failed
 * @param retryAfter how old an unfinished e-mail must be before it is sent again
 * @param giveUpAfter an e-mail that still fails after this long is dropped, so an address never stays in the registry
 */
@ConfigurationProperties("plannu.mail")
public record MailProperties(@DefaultValue("Plannu <no-reply@plannu.local>") String from,
		@DefaultValue("http://localhost:5175") String appUrl, @DefaultValue("") String logoUrl,
		@DefaultValue("5m") Duration retryInterval, @DefaultValue("5m") Duration retryAfter, @DefaultValue("3d") Duration giveUpAfter) {
}
