package com.yelvo.plannu.admin.internal.controllers;

import com.yelvo.plannu.billing.internal.PaymentBodies;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import tools.jackson.databind.JsonNode;

/**
 * The admin panel over HTTP. Deny by default: without the realm role plannu-admin every route under /admin is 403, and that is
 * proved by walking every mapped admin endpoint rather than the three that exist today.
 */
@ExtendWith(OutputCaptureExtension.class)
class AdminEndpointTests extends BillingTestBase {

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping handlers;

	private ApiTestSupport admin() {
		return ApiTestSupport.admin(mvc, json);
	}

	private List<String> adminPaths() {
		TreeSet<String> paths = new TreeSet<>();
		for (RequestMappingInfo info : handlers.getHandlerMethods().keySet()) {
			// Only what a GET can open: the writes under /admin have their own tests (CourtesyEndpointTests).
			if (info.getMethodsCondition().getMethods().contains(org.springframework.web.bind.annotation.RequestMethod.GET)) {
				info.getPathPatternsCondition().getPatternValues().stream().filter(p -> p.startsWith("/admin")).forEach(paths::add);
			}
		}
		return new ArrayList<>(paths);
	}

	@Test
	void everyAdminEndpointIs403ForANormalTokenAnd401WithoutOne() throws Exception {
		List<String> paths = adminPaths();
		assertThat(paths).contains("/admin/subscriptions/summary", "/admin/subscriptions/cancellations", "/admin/users", "/admin/server");
		ApiTestSupport normal = user();

		for (String path : paths) {
			normal.call(HttpMethod.GET, path).andExpect(status().isForbidden())
				.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)).andExpect(jsonPath("$.status").value(403));
			mvc.perform(get(path)).andExpect(status().isUnauthorized());
			admin().call(HttpMethod.GET, path).andExpect(status().isOk());
		}
	}

	@Test
	void aNormalTokenCannotChangeAnythingUnderAdminEither() throws Exception {
		ApiTestSupport normal = user();

		normal.call(HttpMethod.POST, "/admin/users", Map.of()).andExpect(status().isForbidden());
		normal.call(HttpMethod.DELETE, "/admin/users/" + UUID.randomUUID()).andExpect(status().isForbidden());
	}

	@Test
	void anUnknownAdminPathIsDeniedToANormalTokenAndNotFoundForAnAdmin() throws Exception {
		user().call(HttpMethod.GET, "/admin/anything/new").andExpect(status().isForbidden());
		admin().call(HttpMethod.GET, "/admin/anything/new").andExpect(status().isNotFound());
	}

	@Test
	void theSummaryCountsStatusesRevenuePeriodsEndingAndNewAccounts() throws Exception {
		ApiTestSupport before = admin();
		JsonNode start = json.readTree(before.call(HttpMethod.GET, "/admin/subscriptions/summary").andReturn().getResponse().getContentAsString());
		ApiTestSupport payer = user();
		// Someone who signed up and has not subscribed.
		user().call(HttpMethod.GET, "/me").andExpect(status().isOk());
		payer.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
		String subscription = subscriptionOf(payer).asaasSubscriptionId();
		event(uid(), "PAYMENT_CONFIRMED", subscription, 1990L, LocalDate.now(ZoneOffset.ofHours(-3)).toString()).andExpect(status().isOk());
		// Renews in three days; the other paid account of the test run is far from it.
		change(payer, s -> s.withPeriodEnd(LocalDate.now(ZoneOffset.ofHours(-3)).plusDays(3)));

		JsonNode now = json.readTree(before.call(HttpMethod.GET, "/admin/subscriptions/summary").andExpect(status().isOk())
			.andReturn().getResponse().getContentAsString());

		assertThat(now.at("/byStatus")).hasSize(SubscriptionStatus.values().length);
		assertThat(count(now, "ACTIVE") - count(start, "ACTIVE")).isEqualTo(1);
		assertThat(count(now, "NONE") - count(start, "NONE")).isEqualTo(1);
		assertThat(now.at("/expectedMonthlyRevenueCents").asLong() - start.at("/expectedMonthlyRevenueCents").asLong()).isEqualTo(1990);
		assertThat(now.at("/periodsEndingInSevenDays").asLong() - start.at("/periodsEndingInSevenDays").asLong()).isEqualTo(1);
		JsonNode days = now.at("/newAccounts");
		LocalDate today = LocalDate.now(ZoneOffset.ofHours(-3));
		assertThat(days).hasSize(30);
		assertThat(days.get(29).at("/day").asString()).isIn(today.toString(), today.minusDays(1).toString());
		assertThat(days.get(0).at("/day").asString()).isLessThan(days.get(29).at("/day").asString());
		assertThat(days.get(29).at("/accounts").asLong() + days.get(28).at("/accounts").asLong()).isGreaterThanOrEqualTo(3);
	}

	private static long count(JsonNode summary, String status) {
		for (JsonNode row : summary.at("/byStatus")) {
			if (row.at("/status").asString().equals(status)) {
				return row.at("/accounts").asLong();
			}
		}
		throw new AssertionError("no " + status);
	}

	private String page(String query) throws Exception {
		// A URI, not a template: the query is already encoded (a template would encode its "%" again).
		return admin().perform(get(java.net.URI.create("/admin/users" + query))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
	}

	private static String q(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8);
	}

	@Test
	void usersArePagedSearchableAndSortable() throws Exception {
		String tag = "adm" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
		List<String> emails = new ArrayList<>();
		ApiTestSupport busy = null;
		for (String letter : List.of("c", "a", "b")) {
			String email = tag + letter + "@example.com";
			emails.add(email);
			ApiTestSupport api = new ApiTestSupport(mvc, json, email);
			api.call(HttpMethod.GET, "/me").andExpect(status().isOk());
			if (letter.equals("b")) {
				busy = api;
			}
		}
		// A new account cannot write until it pays: this one has.
		change(busy, s -> s.withStatus(SubscriptionStatus.ACTIVE).withPlan(com.yelvo.plannu.billing.Plan.MONTHLY).withPeriodEnd(LocalDate.parse("2030-05-10")));
		String accountId = busy.create("/accounts", Map.of("name", "Secret account name"));
		for (int i = 0; i < 2; i++) {
			Map<String, Object> body = new HashMap<>(Map.of("kind", "EXPENSE", "description", "SECRET-DESCRIPTION-" + i, "amountCents", 987654321L,
				"date", "2026-12-01", "paid", true, "accountId", accountId));
			busy.call(HttpMethod.POST, "/transactions", body).andExpect(status().isCreated());
		}

		JsonNode asc = json.readTree(page("?search=" + q(tag) + "&sort=email&order=ASC"));
		assertThat(asc.at("/total").asLong()).isEqualTo(3);
		assertThat(asc.at("/items")).extracting(n -> n.at("/email").asString()).containsExactly(tag + "a@example.com", tag + "b@example.com", tag + "c@example.com");
		JsonNode desc = json.readTree(page("?search=" + q(tag) + "&sort=email&order=DESC&size=2"));
		assertThat(desc.at("/items")).extracting(n -> n.at("/email").asString()).containsExactly(tag + "c@example.com", tag + "b@example.com");
		assertThat(desc.at("/total").asLong()).isEqualTo(3);
		assertThat(json.readTree(page("?search=" + q(tag) + "&sort=email&order=DESC&size=2&page=1")).at("/items")).hasSize(1);
		JsonNode past = json.readTree(page("?search=" + q(tag) + "&page=9"));
		assertThat(past.at("/items")).isEmpty();
		assertThat(past.at("/total").asLong()).isEqualTo(3);
		assertThat(json.readTree(page("?search=" + q(tag.toUpperCase()))).at("/total").asLong()).isEqualTo(3);

		// What the panel is for: how much each one uses, and where each one stands.
		JsonNode byUse = json.readTree(page("?search=" + q(tag) + "&sort=transactions&order=DESC"));
		JsonNode first = byUse.at("/items/0");
		assertThat(first.at("/email").asString()).isEqualTo(tag + "b@example.com");
		assertThat(first.at("/transactions").asLong()).isEqualTo(2);
		assertThat(first.at("/status").asString()).isEqualTo("ACTIVE");
		assertThat(first.at("/plan").asString()).isEqualTo("MONTHLY");
		assertThat(first.at("/endsAt").asString()).startsWith("2030-05-11T02:59:59");
		assertThat(first.at("/lastSeenAt").isNull()).isFalse();
		assertThat(byUse.at("/items/1/transactions").asLong()).isZero();
		assertThat(byUse.at("/items/1/status").asString()).isEqualTo("NONE");

		// Never an amount, a balance, a description or a name of something of the person.
		String everything = page("?search=" + q(tag));
		assertThat(everything).doesNotContain("SECRET", "987654321", "Secret account name");
	}

	@Test
	void everySortAndTheWildcardsOfTheSearchWork() throws Exception {
		user().call(HttpMethod.GET, "/me").andExpect(status().isOk());

		for (String sort : List.of("name", "email", "createdAt", "lastSeenAt", "plan", "status", "endsAt", "transactions", "attachmentBytes")) {
			for (String order : List.of("ASC", "DESC")) {
				assertThat(json.readTree(page("?sort=" + sort + "&order=" + order)).at("/items")).as(sort + " " + order).isNotEmpty();
			}
		}
		for (String wildcard : List.of("%", "_", "\\", "%%")) {
			assertThat(json.readTree(page("?search=" + q(wildcard))).at("/total").asLong()).as(wildcard).isZero();
		}
		admin().call(HttpMethod.GET, "/admin/users?sort=password").andExpect(status().isBadRequest());
		admin().call(HttpMethod.GET, "/admin/users?order=sideways").andExpect(status().isBadRequest());
		assertThat(json.readTree(page("?size=1000&page=-4")).at("/size").asInt()).isEqualTo(100);
		assertThat(json.readTree(page("?size=1000&page=-4")).at("/page").asInt()).isZero();
		assertThat(json.readTree(page("?size=0")).at("/size").asInt()).isEqualTo(1);
	}

	@Test
	void attachmentBytesAreCounted() throws Exception {
		String email = "adm" + UUID.randomUUID().toString().replace("-", "").substring(0, 12) + "@example.com";
		ApiTestSupport api = new ApiTestSupport(mvc, json, email);
		api.call(HttpMethod.GET, "/me").andExpect(status().isOk());
		change(api, s -> s.withStatus(SubscriptionStatus.ACTIVE).withPlan(com.yelvo.plannu.billing.Plan.MONTHLY).withPeriodEnd(LocalDate.parse("2030-05-10")));
		String accountId = api.create("/accounts", Map.of("name", "A"));
		String transaction = api.read(api.call(HttpMethod.POST, "/transactions", Map.of("kind", "EXPENSE", "description", "d", "amountCents", 100,
			"date", "2026-12-01", "paid", true, "accountId", accountId)), "/0/id");
		byte[] pdf = new byte[] { '%', 'P', 'D', 'F', '-', '1', '.', '7', 1, 2, 3, 4 };

		api.perform(MockMvcRequestBuilders.post("/transactions/" + transaction + "/attachments").contentType(MediaType.APPLICATION_OCTET_STREAM)
			.header("X-File-Name", "secret-file-name.pdf").content(pdf)).andExpect(status().isCreated());

		String body = page("?search=" + q(email));
		assertThat(json.readTree(body).at("/items/0/attachmentBytes").asLong()).isEqualTo(pdf.length);
		assertThat(body).doesNotContain("secret-file-name");
	}

	@Test
	void theAdminRoleOnlyCountsInATokenIssuedToTheWebClient() throws Exception {
		for (String client : new String[] { "plannu-mobile", "plannu-mcp", "something-else" }) {
			ApiTestSupport api = ApiTestSupport.adminOfClient(mvc, json, client);
			api.call(HttpMethod.GET, "/admin/users").andExpect(status().isForbidden());
			api.call(HttpMethod.GET, "/admin/server").andExpect(status().isForbidden());
			// The rest of the API still works for that token: only /admin is closed to it.
			api.call(HttpMethod.GET, "/me").andExpect(status().isOk());
		}
		admin().call(HttpMethod.GET, "/admin/users").andExpect(status().isOk());
	}

	@Test
	void anHugePageNumberDoesNotOverflow() throws Exception {
		admin().call(HttpMethod.GET, "/admin/users?page=2147483647&size=100").andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(0));
		admin().call(HttpMethod.GET, "/admin/users?page=-5&size=0").andExpect(status().isOk()).andExpect(jsonPath("$.page").value(0))
			.andExpect(jsonPath("$.size").value(1));
	}

	@Test
	void readingTheUserListLeavesOneAuditLineWithoutWhatWasSearched(CapturedOutput output) throws Exception {
		ApiTestSupport admin = admin();

		admin.call(HttpMethod.GET, "/admin/users?search=secret.person%40example.com").andExpect(status().isOk());

		assertThat(output.getAll()).contains("Admin user-").contains("read the user list").doesNotContain("secret.person");
		assertThat(output.getAll().split("read the user list", -1).length - 1).isEqualTo(1);
	}

	@Test
	void theServerReportsItsHealth() throws Exception {
		user().call(HttpMethod.GET, "/me").andExpect(status().isOk());

		JsonNode server = json.readTree(admin().call(HttpMethod.GET, "/admin/server").andExpect(status().isOk()).andReturn().getResponse().getContentAsString());

		assertThat(server.at("/version").asString()).isNotBlank();
		assertThat(server.at("/javaVersion").asString()).isNotBlank();
		assertThat(server.at("/uptimeSeconds").asLong()).isNotNegative();
		assertThat(server.at("/cpu/cores").asInt()).isPositive();
		assertThat(server.at("/memory/heapUsedBytes").asLong()).isPositive();
		assertThat(server.at("/memory/heapMaxBytes").asLong()).isPositive();
		assertThat(server.at("/memory/hostTotalBytes").asLong()).isPositive();
		assertThat(server.at("/disk/totalBytes").asLong()).isPositive();
		assertThat(server.at("/disk/freeBytes").asLong()).isPositive();
		assertThat(server.at("/database/sizeBytes").asLong()).isPositive();
		List<Long> sizes = new ArrayList<>();
		server.at("/database/biggestTables").forEach(t -> sizes.add(t.at("/bytes").asLong()));
		assertThat(sizes).isNotEmpty().hasSizeLessThanOrEqualTo(5).isSortedAccordingTo(java.util.Comparator.reverseOrder());
		assertThat(server.at("/pool/max").asInt()).isPositive();
		assertThat(server.at("/pool/total").asInt()).isGreaterThanOrEqualTo(server.at("/pool/active").asInt());
		assertThat(server.at("/requests/count").asLong()).isPositive();
		assertThat(server.at("/requests/meanMillis").asDouble()).isNotNegative();
		assertThat(server.at("/requests/p95Millis").asDouble()).isNotNegative();
		assertThat(server.at("/requests/errorRate").asDouble()).isBetween(0.0, 1.0);
	}

}
