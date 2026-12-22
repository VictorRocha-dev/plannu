package com.yelvo.plannu.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.repositories.SubscriptionRepository;
import com.yelvo.plannu.billing.internal.services.SubscriptionService;
import com.yelvo.plannu.identity.WorkspaceScope;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import com.yelvo.plannu.billing.internal.FakeBillingConfig;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

/**
 * Every call to /mcp is a POST, so the write block of the REST interceptor (by HTTP method) cannot tell a read from a write:
 * the tools ask the subscription themselves. A person whose access is read only still reads everything and is told, with the
 * code of the API, why a write is refused.
 */
@TestPropertySource(properties = "plannu.billing.enabled=true")
@Import(FakeBillingConfig.class)
class McpBillingTests extends McpTestBase {

	@Autowired
	private SubscriptionRepository subscriptions;
	@Autowired
	private SubscriptionService access;
	@Autowired
	private WorkspaceScope scope;
	@Autowired
	private PlatformTransactionManager txManager;

	private void setStatus(McpUser user, SubscriptionStatus status) throws Exception {
		HttpResponse<String> me = HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create(baseUrl() + "/me"))
			.header("Authorization", "Bearer " + token(user.subject(), ISSUER, List.of("plannu-api"), null)).GET().build(), HttpResponse.BodyHandlers.ofString());
		JsonNode body = json.readTree(me.body());
		UUID userId = UUID.fromString(body.path("userId").asText());
		UUID workspace = UUID.fromString(body.path("workspace").path("id").asText());
		scope.callIn(workspace, () -> {
			new TransactionTemplate(txManager).executeWithoutResult(tx -> subscriptions.save(subscriptions.lockByUser(userId).orElseThrow().withStatus(status)));
			return null;
		});
		access.invalidate(userId);
	}

	@Test
	void anExpiredSubscriptionStillReadsButEveryWriteAnswersTheSame402AsRest() throws Exception {
		McpUser user = newUser();
		setStatus(user, SubscriptionStatus.COMP);
		String account = user.id("accounts_save", Map.of("name", "Conta"));
		setStatus(user, SubscriptionStatus.EXPIRED);

		assertThat(user.call("accounts_list").size()).isEqualTo(1);
		assertThat(user.call("plannu_overview").path("accounts").path("count").asInt()).isEqualTo(1);
		assertThat(user.call("reports_month_totals").has("incomeCents")).isTrue();
		assertThat(user.client().listTools().tools()).isNotEmpty();

		for (Map.Entry<String, Map<String, Object>> write : Map.of(
			"accounts_save", Map.<String, Object>of("name", "Outra"),
			"accounts_delete", Map.<String, Object>of("id", account),
			"transactions_create", Map.<String, Object>of("kind", "EXPENSE", "description", "x", "amountCents", 100, "date", "2026-01-01", "accountId", account),
			"statements_import", Map.<String, Object>of("accountId", account, "dryRun", true, "rows", java.util.List.of()),
			"preferences_save", Map.<String, Object>of("dailyBalance", true)).entrySet()) {
			JsonNode error = user.fail(write.getKey(), write.getValue());
			assertThat(error.path("status").asInt()).as(write.getKey()).isEqualTo(402);
			assertThat(error.path("code").asText()).isEqualTo("subscription_required");
			assertThat(error.path("error").asText()).isEqualTo("Sua assinatura venceu. Assine para continuar editando.");
		}
		assertThat(user.call("accounts_list").size()).isEqualTo(1);
	}

	/**
	 * The rule that keeps the write block honest: EVERY tool that is not read only, including one written next year, must answer
	 * 402 to a person whose subscription only allows reading. The arguments are built from each tool's own schema, so a new tool
	 * needs no change here, and a tool that forgot {@code McpTools.write} (and so answers something else) fails this test.
	 */
	@Test
	void everyToolThatWritesIsBlockedWhenTheSubscriptionOnlyAllowsReading() throws Exception {
		McpUser user = newUser();
		setStatus(user, SubscriptionStatus.EXPIRED);
		var writers = user.client().listTools().tools().stream().filter(tool -> !Boolean.TRUE.equals(tool.annotations().readOnlyHint())).toList();
		assertThat(writers.size()).isGreaterThan(30);

		for (var tool : writers) {
			JsonNode schema = json.valueToTree(tool.inputSchema());
			Map<String, Object> arguments = new java.util.LinkedHashMap<>();
			for (JsonNode name : schema.path("required")) {
				arguments.put(name.asText(), sample(schema.path("properties").path(name.asText()), schema, 0));
			}

			var result = user.raw(tool.name(), arguments);

			assertThat(result.isError()).as(tool.name() + " must be refused").isTrue();
			JsonNode error = json.readTree(text(result));
			assertThat(error.path("status").asInt()).as(tool.name() + " must answer 402 but said: " + text(result)).isEqualTo(402);
			assertThat(error.path("code").asText()).as(tool.name()).isEqualTo("subscription_required");
		}
	}

	/** A value that fits the schema, with the fewest fields (only the required ones). */
	private static Object sample(JsonNode node, JsonNode root, int depth) {
		if (node.has("$ref")) {
			String[] path = node.path("$ref").asText().replaceFirst("^#/", "").split("/");
			JsonNode target = root;
			for (String part : path) {
				target = target.path(part);
			}
			return sample(target, root, depth + 1);
		}
		if (node.has("enum")) {
			return node.path("enum").get(0).asText();
		}
		for (String choice : List.of("oneOf", "anyOf", "allOf")) {
			if (node.has(choice)) {
				return sample(node.path(choice).get(0), root, depth + 1);
			}
		}
		JsonNode type = node.path("type");
		String name = type.isArray() ? type.get(0).asText() : type.asText("object");
		String format = node.path("format").asText("");
		return switch (name) {
			case "string" -> switch (format) {
				case "uuid" -> UUID.randomUUID().toString();
				case "date" -> "2026-01-01";
				case "date-time" -> "2026-01-01T00:00:00Z";
				default -> "x";
			};
			case "integer" -> 1;
			case "number" -> 1;
			case "boolean" -> true;
			case "array" -> depth > 6 ? List.of() : List.of(sample(node.path("items"), root, depth + 1));
			default -> {
				Map<String, Object> object = new java.util.LinkedHashMap<>();
				for (JsonNode field : node.path("required")) {
					object.put(field.asText(), sample(node.path("properties").path(field.asText()), root, depth + 1));
				}
				yield object;
			}
		};
	}

}
