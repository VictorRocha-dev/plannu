package com.yelvo.plannu.planning.internal;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.ledger.internal.LedgerTestBase;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;

/**
 * Arrangement of the planning, agenda and preferences tests: like the ledger tests, plus a clock the test can set,
 * so the cases of the old Vitest files (which pass "today" to the functions) can use their dates.
 */
@Import(PlanningTestBase.TimeTravel.class)
public abstract class PlanningTestBase extends LedgerTestBase {

	/** The day the old tests used as today (a Monday). */
	protected static final String TODAY = "2026-12-14";

	@Autowired
	protected SettableClock clock;

	@BeforeEach
	void backToTheRealDay() {
		clock.back();
	}

	/** Sets today (noon in Brasília). */
	protected void today(String date) {
		clock.set(LocalDate.parse(date));
	}

	/** Moves the clock forward from where it is (noon of the day set, for the tests that follow time inside a day). */
	protected void advance(java.time.Duration time) {
		clock.advance(time);
	}

	protected static LocalDate realToday() {
		return LocalDate.now(ZoneOffset.ofHours(-3));
	}

	protected static List<Map<String, Object>> parts(Map<String, Object>... parts) {
		return new ArrayList<>(List.of(parts));
	}

	protected static Map<String, Object> part(String name, long reais) {
		return part(name, reais, "SPENDING", "5468dc");
	}

	protected static Map<String, Object> part(String name, long reais, String kind, String color) {
		Map<String, Object> part = new HashMap<>();
		part.put("name", name);
		part.put("icon", "home");
		part.put("color", color);
		part.put("kind", kind);
		part.put("amountCents", reais * 100);
		return part;
	}

	protected static Map<String, Object> budget(long totalReais, List<Map<String, Object>> parts) {
		Map<String, Object> body = new HashMap<>();
		body.put("totalCents", totalReais * 100);
		body.put("parts", parts);
		return body;
	}

	/** R$ 8.800 in three parts ("Contas fixas" 4.000, "Dia a dia" 2.000, "Guardar" 800), which leaves R$ 2.000 in "Livre". */
	protected static Map<String, Object> standardBudget() {
		return budget(8800, parts(part("Contas fixas", 4000), part("Dia a dia", 2000, "SPENDING", "e8632c"),
			part("Guardar", 800, "SAVING", "c2417f")));
	}

	/** Saves the budget and answers the ids of its parts, in order. */
	protected List<String> saveBudget(ApiTestSupport api, Map<String, Object> body) throws Exception {
		String response = api.call(HttpMethod.PUT, "/budget", body).andReturn().getResponse().getContentAsString();
		List<String> ids = new ArrayList<>();
		json.readTree(response).at("/parts").forEach(part -> ids.add(part.get("id").asText()));
		return ids;
	}

	/** An expense of R$ {@code reais} placed in a part, in "free" or in no part (null). */
	protected static Map<String, Object> placed(String accountId, long reais, String date, String place) {
		Map<String, Object> body = expense(accountId, "Compra", reais * 100, date);
		body.put("budget", place);
		return body;
	}

	protected static Map<String, Object> reserve(long targetReais, List<String> accountIds) {
		Map<String, Object> body = new HashMap<>();
		body.put("targetCents", targetReais * 100);
		body.put("extraCents", 0);
		body.put("accountIds", accountIds);
		body.put("yieldKind", "CDI");
		body.put("cdiShare", 1);
		body.put("cdiRate", 0.1365);
		body.put("fixedRate", 0);
		body.put("planMode", "MONTHLY");
		body.put("monthlyCents", 0);
		body.put("targetMonth", null);
		body.put("milestones", null);
		return body;
	}

	/** Sets the balance of an account with an adjustment dated {@code date}. */
	protected static void balanceOf(ApiTestSupport api, String accountId, long cents, String date) throws Exception {
		api.call(HttpMethod.POST, "/transactions/adjustments", Map.of("accountId", accountId, "targetCents", cents, "date", date));
	}

	/** A clock the tests set; it follows the real one until then. */
	public static final class SettableClock extends Clock {

		private final ZoneId zone = ZoneOffset.ofHours(-3);
		private volatile Instant fixed;

		void set(LocalDate date) {
			fixed = date.atTime(12, 0).atZone(zone).toInstant();
		}

		void back() {
			fixed = null;
		}

		void advance(java.time.Duration time) {
			fixed = instant().plus(time);
		}

		@Override
		public ZoneId getZone() {
			return zone;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return Clock.fixed(instant(), zone);
		}

		@Override
		public Instant instant() {
			return fixed != null ? fixed : Instant.now();
		}

	}

	@TestConfiguration(proxyBeanMethods = false)
	static class TimeTravel {

		@Bean
		@Primary
		SettableClock settableClock() {
			return new SettableClock();
		}

	}

}
