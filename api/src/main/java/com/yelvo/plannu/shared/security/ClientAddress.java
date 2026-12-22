package com.yelvo.plannu.shared.security;

import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/**
 * The address of the person on the other side, for the things that must know it (Asaas asks for the buyer's IP with a card,
 * and the card attempts are limited by it). The API is called by the web app's server, so the address on the connection is the
 * web server's. The web server (the BFF) forwards the person's address in {@code X-Plannu-Client-IP}, and it is believed only
 * when BOTH hold: the token was issued to {@code plannu-web}, and the caller proves to be the BFF with the shared secret
 * {@code X-Plannu-Bff-Proof} ({@code PLANNU_BFF_SECRET}, constant-time comparison). A browser holding its own token has the
 * first and never the second, so it cannot forge the address; without a configured secret nothing is ever believed.
 * Anything else gets the address of the connection.
 */
@Component
public class ClientAddress {

	public static final String ADDRESS_HEADER = "X-Plannu-Client-IP";
	public static final String PROOF_HEADER = "X-Plannu-Bff-Proof";
	private static final Pattern LITERAL = Pattern.compile("^(?:[0-9]{1,3}(?:\\.[0-9]{1,3}){3}|[0-9A-Fa-f:]{2,39})$");

	private final byte[] secret;

	public ClientAddress(@Value("${plannu.security.bff-secret:}") String secret) {
		this.secret = secret == null || secret.isBlank() ? null : sha256(secret.strip());
	}

	public String of(HttpServletRequest request) {
		String forwarded = request.getHeader(ADDRESS_HEADER);
		if (secret != null && forwarded != null && LITERAL.matcher(forwarded.strip()).matches() && fromWebClient()
				&& MessageDigest.isEqual(secret, sha256(String.valueOf(request.getHeader(PROOF_HEADER))))) {
			return forwarded.strip();
		}
		return request.getRemoteAddr();
	}

	private static boolean fromWebClient() {
		var auth = SecurityContextHolder.getContext().getAuthentication();
		return auth != null && auth.getPrincipal() instanceof Jwt jwt && RealmRoles.ADMIN_CLIENT.equals(jwt.getClaimAsString("azp"));
	}

	private static byte[] sha256(String value) {
		try {
			return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
		}
		catch (java.security.NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}

}
