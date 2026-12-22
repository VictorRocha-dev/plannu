package com.yelvo.plannu.shared.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/**
 * The address of the person is believed only with the web token AND the proof; everything else is the connection's address.
 */
class ClientAddressTests {

	private static final String SECRET = "a-shared-secret";

	@AfterEach
	void clear() {
		SecurityContextHolder.clearContext();
	}

	private static void signedInAs(String client) {
		Jwt jwt = Jwt.withTokenValue("t").header("alg", "none").subject("s").claim("azp", client).issuedAt(Instant.now())
			.expiresAt(Instant.now().plusSeconds(60)).build();
		SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt, AuthorityUtils.NO_AUTHORITIES));
	}

	private static MockHttpServletRequest request(String address, String proof) {
		MockHttpServletRequest request = new MockHttpServletRequest();
		request.setRemoteAddr("10.0.0.7");
		if (address != null) {
			request.addHeader(ClientAddress.ADDRESS_HEADER, address);
		}
		if (proof != null) {
			request.addHeader(ClientAddress.PROOF_HEADER, proof);
		}
		return request;
	}

	@Test
	void theForwardedAddressIsBelievedWithTheWebTokenAndTheProof() {
		signedInAs("plannu-web");

		assertThat(new ClientAddress(SECRET).of(request(" 203.0.113.9 ", SECRET))).isEqualTo("203.0.113.9");
	}

	@Test
	void anythingMissingFallsBackToTheConnection() {
		ClientAddress address = new ClientAddress(SECRET);
		signedInAs("plannu-web");
		assertThat(address.of(request("203.0.113.9", null))).isEqualTo("10.0.0.7");
		assertThat(address.of(request("203.0.113.9", "wrong"))).isEqualTo("10.0.0.7");
		assertThat(address.of(request(null, SECRET))).isEqualTo("10.0.0.7");
		assertThat(address.of(request("not an address", SECRET))).isEqualTo("10.0.0.7");
		signedInAs("plannu-mobile");
		assertThat(address.of(request("203.0.113.9", SECRET))).isEqualTo("10.0.0.7");
		SecurityContextHolder.clearContext();
		assertThat(address.of(request("203.0.113.9", SECRET))).isEqualTo("10.0.0.7");
	}

	@Test
	void withoutASecretNothingIsEverBelieved() {
		signedInAs("plannu-web");

		for (String secret : List.of("", "   ")) {
			assertThat(new ClientAddress(secret).of(request("203.0.113.9", secret))).isEqualTo("10.0.0.7");
		}
		assertThat(new ClientAddress(null).of(request("203.0.113.9", "x"))).isEqualTo("10.0.0.7");
	}

}
