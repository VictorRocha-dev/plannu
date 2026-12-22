package com.yelvo.plannu.billing.internal.config;

import java.time.Duration;
import java.util.List;
import java.util.Locale;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The settings of {@code plannu.billing.*}.
 *
 * @param enabled false for a server you host yourself: no trial, no charge and no blocking
 * @param compEmails accounts with these e-mails get the courtesy status (full access, never charged) the first time
 *        they are checked; taking an e-mail off the list does not take the courtesy away (change the row to do that)
 * @param monthlyPriceCents the monthly charge in cents (R$ 19,90); an Asaas subscription that already exists keeps the value it
 *        was created with
 * @param yearlyPriceCents 0: the yearly plan is not offered
 * @param accessCacheTtl how long a server remembers an account's subscription between two writes; a payment, a
 *        cancellation and a subscription made through this server take effect at once, a change from another
 *        server instance within this time
 */
@ConfigurationProperties("plannu.billing")
public record BillingProperties(@DefaultValue("true") boolean enabled, @DefaultValue List<String> compEmails,
		@DefaultValue("30s") Duration accessCacheTtl, @DefaultValue("1990") long monthlyPriceCents,
		@DefaultValue("0") long yearlyPriceCents, @DefaultValue Asaas asaas) {

	/**
	 * @param env sandbox or production, which picks the host unless baseUrl is set
	 * @param baseUrl overrides the host (a mock server)
	 * @param apiKey empty: the server starts, and subscribing answers that payments are unavailable
	 * @param webhookToken the "Auth Token" of the Asaas webhook; empty: every webhook is refused with 401
	 * @param timeout limit of each call to Asaas
	 */
	public record Asaas(@DefaultValue("sandbox") String env, String baseUrl, String apiKey, String webhookToken,
			@DefaultValue("10s") Duration timeout) {
	}

	public boolean isCourtesy(String email) {
		return email != null && compEmails.stream().anyMatch(listed -> listed.trim().toLowerCase(Locale.ROOT).equals(email.trim().toLowerCase(Locale.ROOT)));
	}

}
