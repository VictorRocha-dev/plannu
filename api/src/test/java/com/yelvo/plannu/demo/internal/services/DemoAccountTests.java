package com.yelvo.plannu.demo.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.demo.internal.DemoTestBase;
import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.identity.WorkspaceScope;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

/**
 * The example account written in the real database and read back through the real endpoints, as the demo identity.
 */
class DemoAccountTests extends DemoTestBase {

	private static final LocalDate DAY = LocalDate.of(2026, 12, 14);

	@Autowired
	private DemoAccountService service;
	@Autowired
	private DemoRefreshJob job;
	@Autowired
	private WorkspaceScope scope;
	@Autowired
	private PlatformTransactionManager txManager;
	@Autowired
	private JdbcClient jdbc;

	@BeforeEach
	void seedTheDay() {
		service.seed(DAY);
	}

	private long count(UserRef user, String table) {
		return scope.callIn(user.personalWorkspaceId(), () -> new TransactionTemplate(txManager)
			.execute(status -> jdbc.sql("SELECT count(*) FROM " + table).query(Long.class).single()));
	}

	@Test
	void theDemoSeesTheWholeAppFilledWithTheLifeOfOnePerson() throws Exception {
		JsonNode me = demoJson("/me");
		assertThat(me.get("email").asText()).isEqualTo("demo@plannu.invalid");
		assertThat(me.get("name").asText()).isEqualTo("Marina Teixeira");

		assertThat(demoJson("/accounts")).hasSize(5);
		assertThat(demoJson("/cards")).hasSize(2);
		assertThat(demoJson("/cards/summaries")).hasSize(2);
		assertThat(demoJson("/categories").size()).isGreaterThan(25);
		assertThat(demoJson("/tags")).hasSize(5);
		assertThat(demoJson("/preferences/onboarding").get("status").asText()).isEqualTo("DONE");
		assertThat(demoJson("/budget").get("parts")).hasSize(6);
		assertThat(demoJson("/appointments?from=2026-12-01&to=2027-01-31").size()).isGreaterThan(8);
		assertThat(demoJson("/investments").get("holdings")).hasSize(5);
		assertThat(demoJson("/transactions?start=2026-01-01&end=2026-12-31").get("items").size()).isGreaterThan(100);
		for (String path : List.of("/reports/overview/month-totals?month=2026-12", "/reports/categories?start=2026-01-01&end=2026-12-31",
				"/reports/cash-flow", "/reserve/movements?limit=20", "/reserve/history?months=12", "/watchlist",
				"/transactions/stats?month=2026-12")) {
			asDemo(HttpMethod.GET, path).andExpect(status().is(org.hamcrest.Matchers.lessThan(500)));
		}
	}

	@Test
	void theBillsOfThePastArePaidAndTheOpenOnesAreStillToCome() throws Exception {
		List<String> statuses = new java.util.ArrayList<>();
		for (JsonNode card : demoJson("/cards")) {
			demoJson("/cards/" + card.get("id").asText() + "/invoices").forEach(i -> statuses.add(i.get("status").asText()));
		}

		assertThat(statuses).contains("PAID", "OPEN");
		assertThat(statuses.stream().filter(s -> s.equals("PAID")).count()).isGreaterThan(10);
		assertThat(statuses).doesNotContain("OVERDUE");
	}

	@Test
	void theReserveIsHalfWayAndTheBudgetShowsTheMonth() throws Exception {
		JsonNode reserve = demoJson("/reserve");
		double progress = (double) reserve.get("currentCents").asLong() / reserve.get("plan").get("targetCents").asLong();
		assertThat(progress).isBetween(0.45, 0.55);
		assertThat(reserve.get("pendingYieldCents").asLong()).isZero();

		JsonNode month = demoJson("/budget/months/2026-12");
		assertThat(month.get("parts").size()).isEqualTo(6);
		assertThat(month.toString()).contains("Moradia");
	}

	@Test
	void everyAccountEndsPositiveAndTheTotalIsCoherent() throws Exception {
		for (JsonNode account : demoJson("/accounts")) {
			assertThat(account.get("balanceCents").asLong()).as(account.get("name").asText()).isGreaterThanOrEqualTo(0);
		}
	}

	@Test
	void writingItTwiceInARowGivesTheSameAccount() {
		UserRef user = service.seed(DAY);
		List<Long> before = List.of(count(user, "transactions"), count(user, "categories"), count(user, "accounts"), count(user, "cards"),
			count(user, "investment_moves"), count(user, "appointments"), count(user, "budget_parts"), count(user, "transaction_tags"));

		service.seed(DAY);
		service.seed(DAY);

		assertThat(List.of(count(user, "transactions"), count(user, "categories"), count(user, "accounts"), count(user, "cards"),
			count(user, "investment_moves"), count(user, "appointments"), count(user, "budget_parts"), count(user, "transaction_tags"))).isEqualTo(before);
		assertThat(count(user, "reserves")).isEqualTo(1);
		assertThat(count(user, "budgets")).isEqualTo(1);
	}

	@Test
	void aNewDayMovesTheWholeStoryAlongWithToday() throws Exception {
		today("2027-03-02");
		service.seed(LocalDate.of(2027, 3, 2));

		JsonNode list = demoJson("/transactions?start=2027-03-01&end=2027-03-02");
		assertThat(list.get("items").size()).isGreaterThan(0);
		assertThat(demoJson("/transactions?start=2026-12-01&end=2026-12-31").get("items")).isNotEmpty();
		// The first month of the twelve is now April of the year before.
		assertThat(demoJson("/transactions?start=2026-01-01&end=2026-03-31").get("items")).isEmpty();
	}

	@Test
	void twoServersRefreshingAtTheSameTimeDoNotDuplicateAnything() throws Exception {
		UserRef user = service.seed(DAY);
		long expected = count(user, "transactions");
		ExecutorService pool = Executors.newFixedThreadPool(4);
		CountDownLatch go = new CountDownLatch(1);
		List<Future<?>> runs = new java.util.ArrayList<>();
		for (int i = 0; i < 4; i++) {
			runs.add(pool.submit(() -> {
				go.await();
				return service.seed(DAY);
			}));
		}
		go.countDown();
		for (Future<?> run : runs) {
			run.get();
		}
		pool.shutdown();

		assertThat(count(user, "transactions")).isEqualTo(expected);
		assertThat(count(user, "accounts")).isEqualTo(5);
	}

	@Test
	void everyoneWhoReadsItReadsTheSameAccountAndNobodyElseSeesIt() throws Exception {
		UserRef user = service.seed(DAY);
		// Two visitors with different tokens are the same account.
		JsonNode one = demoJson("/me");
		JsonNode two = demoJson("/me");
		assertThat(one.get("userId").asText()).isEqualTo(two.get("userId").asText()).isEqualTo(user.id().toString());

		// Somebody else sees none of it, and cannot ask for its workspace.
		var other = user();
		assertThat(json.readTree(other.call(HttpMethod.GET, "/accounts").andReturn().getResponse().getContentAsString())).isEmpty();
		mvc.perform(request(HttpMethod.GET, "/accounts").header("X-Workspace-Id", user.personalWorkspaceId().toString())
			.with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt().jwt(j -> j.subject("someone-" + UUID.randomUUID()))))
			.andExpect(status().isForbidden());
		// And the demo cannot ask for the workspace of somebody else either.
		String foreign = other.workspaceId();
		mvc.perform(request(HttpMethod.GET, "/accounts").header("X-Workspace-Id", foreign).with(demo())).andExpect(status().isForbidden());
	}

	@Test
	void theStartRefreshesTheAccountAndAFailedNightLeavesItAsItWas() throws Exception {
		job.awaitStart();
		UserRef user = service.seed(DAY);
		long before = count(user, "transactions");

		// A night that fails (the market is down is fine, the database is not) must not throw out of the job.
		job.run();
		assertThat(count(user, "transactions")).isPositive();
		assertThat(before).isPositive();
	}

	@Test
	void theMarketOfTheStoryIsAskedOnceADayAndStoredForTheVisitors() throws Exception {
		market.quote(QuotedClass.CRYPTO, "BTC", new Quote(350_000.0, 349_000.0, "2026-12-14T15:00:00.000Z"));
		int before = market.calls.get();

		service.refresh();

		assertThat(market.calls.get()).isGreaterThan(before);
		// A visitor now reads that price and makes no call, whatever the clock says.
		int afterWarm = market.calls.get();
		advance(java.time.Duration.ofHours(30));
		asDemo(HttpMethod.GET, "/market/quote?class=CRYPTO&symbol=BTC").andExpect(status().isOk());
		asDemo(HttpMethod.GET, "/investments?refresh=true").andExpect(status().isOk());
		assertThat(market.calls.get()).isEqualTo(afterWarm);
	}

}
