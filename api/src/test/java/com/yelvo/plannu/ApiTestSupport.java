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
		this.mvc = mvc;
		this.json = json;
		String subject = "user-" + UUID.randomUUID();
		this.token = jwt().jwt(j -> j.subject(subject).claim("email", subject + "@example.com").claim("name", subject));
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
