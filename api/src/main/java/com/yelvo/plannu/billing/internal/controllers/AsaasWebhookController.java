package com.yelvo.plannu.billing.internal.controllers;

import com.yelvo.plannu.billing.internal.config.BillingProperties;
import com.yelvo.plannu.billing.internal.dto.WebhookResponse;
import com.yelvo.plannu.billing.internal.rules.AsaasEvent;
import com.yelvo.plannu.billing.internal.rules.WebhookRules;
import com.yelvo.plannu.billing.internal.services.WebhookService;
import com.yelvo.plannu.shared.web.ProblemException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The Asaas webhook. The one public route of the API besides the health probes and the API description: no bearer token,
 * only the {@code asaas-access-token} header, compared in constant time with {@code ASAAS_WEBHOOK_TOKEN}. Without a configured
 * token every call is refused with 401.
 */
@RestController
@RequestMapping("/billing/webhook")
@Tag(name = "Billing")
class AsaasWebhookController {

	private static final Logger log = LoggerFactory.getLogger(AsaasWebhookController.class);

	private final BillingProperties properties;
	private final WebhookService webhooks;
	private final ObjectMapper json;

	AsaasWebhookController(BillingProperties properties, WebhookService webhooks, ObjectMapper json) {
		this.properties = properties;
		this.webhooks = webhooks;
		this.json = json;
	}

	@PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
	@SecurityRequirements
	@Operation(summary = "Receive an Asaas event",
		description = "Public route for Asaas only: it needs the header `asaas-access-token`, not a bearer token. Events are "
			+ "delivered at least once; the event id makes a redelivery harmless.")
	@ApiResponse(responseCode = "401", description = "Wrong, missing or unconfigured token",
		content = @Content(mediaType = "application/problem+json"))
	@ApiResponse(responseCode = "404", description = "Billing is off on this server",
		content = @Content(mediaType = "application/problem+json"))
	WebhookResponse receive(@RequestHeader(name = "asaas-access-token", required = false) @Parameter(description = "The webhook Auth Token") String token,
			@RequestBody(required = false) String body) {
		if (!properties.enabled()) {
			throw ProblemException.notFound("Not found.");
		}
		String expected = properties.asaas().webhookToken();
		if (expected == null || expected.isBlank()) {
			log.error("Billing webhook: ASAAS_WEBHOOK_TOKEN is not set; every delivery is refused.");
		}
		if (!WebhookRules.tokenMatches(token, expected)) {
			throw ProblemException.unauthorized("Não autorizado.");
		}
		JsonNode tree = read(body);
		AsaasEvent event = AsaasEvent.parse(tree).orElseThrow(() -> ProblemException.invalid("Evento inválido."));
		// Only the event id and type are ever logged: the payload can carry personal data.
		return new WebhookResponse(true, webhooks.handle(event, tree).name());
	}

	private JsonNode read(String body) {
		try {
			return body == null ? null : json.readTree(body);
		}
		catch (JacksonException e) {
			return null;
		}
	}

}
