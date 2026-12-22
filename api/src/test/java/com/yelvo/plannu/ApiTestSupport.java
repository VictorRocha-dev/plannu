package com.yelvo.plannu;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import java.util.UUID;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Calls the API as a signed-in user. Every instance is a new person with a personal workspace of their own
 * (provisioned by their first request), so tests never see each other's data.
 */
public final class ApiTestSupport {

	private final MockMvc mvc;
	private final ObjectMapper json;
	private final RequestPostProcessor token;

	public ApiTestSupport(MockMvc mvc, ObjectMapper json) {
		this(mvc, json, null, null, true);
	}

	/** A new person with the given e-mail. */
	public ApiTestSupport(MockMvc mvc, ObjectMapper json, String email) {
		this(mvc, json, email, null, true);
	}

	/** @param adminClient when set, the person holds the realm role plannu-admin in a token issued to this client */
	private ApiTestSupport(MockMvc mvc, ObjectMapper json, String email, String adminClient, boolean verified) {
		this(mvc, json, email, adminClient, verified, adminClient != null);
	}

	private ApiTestSupport(MockMvc mvc, ObjectMapper json, String email, String adminClient, boolean verified, boolean admin) {
		this.mvc = mvc;
		this.json = json;
		String subject = "user-" + UUID.randomUUID();
		String address = email == null ? subject + "@example.com" : email;
		JwtRequestPostProcessor jwt = jwt().jwt(j -> {
			j.subject(subject).claim("email", address).claim("name", subject).claim("email_verified", verified);
			if (adminClient != null) {
				j.claim("azp", adminClient);
			}
		});
		// What the realm's role mapper puts in the token, once RealmRoles has turned it into an authority.
		this.token = admin ? jwt.authorities(new SimpleGrantedAuthority("ROLE_plannu-admin")) : jwt;
	}

	/** A person whose e-mail the identity provider did not verify (email_verified false). */
	public static ApiTestSupport unverified(MockMvc mvc, ObjectMapper json, String email) {
		return new ApiTestSupport(mvc, json, email, null, false);
	}

	/** A new person who holds the realm role plannu-admin. */
	public static ApiTestSupport admin(MockMvc mvc, ObjectMapper json) {
		return new ApiTestSupport(mvc, json, null, "plannu-web", true);
	}

	/** An ordinary person whose token was issued to the given client (claim azp): the web app, the mobile app... */
	public static ApiTestSupport ofClient(MockMvc mvc, ObjectMapper json, String client) {
		return new ApiTestSupport(mvc, json, null, client, true, false);
	}

	/** Holds the admin role but in a token issued to another client (a mapper misconfigured, or a stolen mobile token). */
	public static ApiTestSupport adminOfClient(MockMvc mvc, ObjectMapper json, String client) {
		return new ApiTestSupport(mvc, json, null, client, true);
	}

	public ResultActions call(HttpMethod method, String path, Object body) throws Exception {
		MockHttpServletRequestBuilder builder = request(method, path).with(token);
		if (body != null) {
			builder.contentType(MediaType.APPLICATION_JSON).content(body instanceof String s ? s : json.writeValueAsString(body));
		}
		return mvc.perform(builder);
	}

	public ResultActions call(HttpMethod method, String path) throws Exception {
		return call(method, path, null);
	}

	/** Performs a request built by the caller (raw bodies, headers) as this user. */
	public ResultActions perform(MockHttpServletRequestBuilder builder) throws Exception {
		return mvc.perform(builder.with(token));
	}

	/** The id of the user in Plannu. */
	public String userId() throws Exception {
		return read(mvc.perform(get("/me").with(token)), "/userId");
	}

	/** The id of the personal workspace (sent as X-Workspace-Id it selects the same workspace). */
	public String workspaceId() throws Exception {
		return read(mvc.perform(get("/me").with(token)), "/workspace/id");
	}

	/** POSTs a body and returns the id of what was created. */
	public String create(String path, Object body) throws Exception {
		return read(call(HttpMethod.POST, path, body), "/id");
	}

	public String read(ResultActions result, String pointer) throws Exception {
		JsonNode node = json.readTree(result.andReturn().getResponse().getContentAsString());
		return node.at(pointer).asText();
	}

}
