package com.yelvo.plannu.mcp;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The settings of {@code plannu.mcp.*}.
 *
 * @param audience the audience a token must have to open the MCP endpoint. It is NOT the audience of the REST API: the
 *        client of the assistants gets tokens for this one only, so a token given to an assistant opens /mcp and never the
 *        REST API, and a token of the web app never opens /mcp
 * @param scope the OAuth scope a token must carry to call the MCP endpoint, for example {@code mcp:tools}; empty (the
 *        default) asks for none, because the audience is already checked and Keycloak only issues a scope that exists in the
 *        realm. Set it once the realm has a client scope with that name
 * @param resourceUrl the public URL of the MCP endpoint (the "resource" of RFC 9728), for example
 *        {@code https://api.plannu.app/mcp}; empty derives it from the request, which behind a proxy needs the forwarded headers
 * @param deniedEmails e-mails (any case) that are refused on the MCP endpoint with 403, such as the public demo account,
 *        which must never be driven by an assistant
 */
@ConfigurationProperties("plannu.mcp")
public record McpProperties(@DefaultValue("plannu-mcp") String audience, @DefaultValue("") String scope,
		@DefaultValue("") String resourceUrl, @DefaultValue List<String> deniedEmails) {
}
