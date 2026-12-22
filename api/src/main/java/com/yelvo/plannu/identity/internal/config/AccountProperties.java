package com.yelvo.plannu.identity.internal.config;

import java.time.Duration;
import java.util.List;
import java.util.Locale;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The settings of {@code plannu.account.*}.
 *
 * @param terms the Termos de uso and Política de privacidade in force
 * @param deletion how an account is deleted
 * @param protectedClients OAuth clients (the token's azp) whose account can be neither renamed nor deleted: the live demo, a service
 *        account whose token has no e-mail to match; compared ignoring case
 */
@ConfigurationProperties("plannu.account")
public record AccountProperties(@DefaultValue Terms terms, @DefaultValue Deletion deletion,
		@DefaultValue("plannu-demo") List<String> protectedClients) {

	public boolean isProtectedClient(String client) {
		return client != null && protectedClients.stream().anyMatch(listed -> listed.trim().equalsIgnoreCase(client.trim()));
	}

	/**
	 * @param version the version in force. It must sort chronologically as text (start it with the date: 2026-12-22): a person
	 *        who accepted an older version has to accept again, one who accepted a newer one (a rollback) does not
	 */
	public record Terms(@DefaultValue("2026-12-23-preliminar") String version) {
	}

	/**
	 * @param waitingPeriod how long the data is kept after the request (7 days, decided by the owner); the person can restore until then
	 * @param protectedEmails accounts that cannot be deleted (the owner's, the live demo's); compared ignoring case
	 * @param jobInterval pause between two runs of the job that deletes what is due
	 * @param jobInitialDelay wait after the server starts before the first run
	 * @param batchSize accounts one run takes
	 * @param lease how long a run owns the accounts it took; a run that crashes is resumed after this
	 * @param tokenGrace how long after the login is removed from Keycloak the rows are kept: at least the longest access token
	 *        lifespan of the realm (5 minutes), so a token still alive cannot create a new empty account
	 * @param retryBase the first wait after a failure; it doubles on each failure up to retryMax
	 * @param retryMax the longest wait between two attempts
	 */
	public record Deletion(@DefaultValue("7d") Duration waitingPeriod, @DefaultValue List<String> protectedEmails,
			@DefaultValue("5m") Duration jobInterval, @DefaultValue("1m") Duration jobInitialDelay,
			@DefaultValue("20") int batchSize, @DefaultValue("15m") Duration lease, @DefaultValue("10m") Duration tokenGrace,
			@DefaultValue("5m") Duration retryBase, @DefaultValue("6h") Duration retryMax) {

		public boolean isProtected(String email) {
			return email != null && protectedEmails.stream()
				.anyMatch(listed -> listed.trim().toLowerCase(Locale.ROOT).equals(email.trim().toLowerCase(Locale.ROOT)));
		}

	}

}
