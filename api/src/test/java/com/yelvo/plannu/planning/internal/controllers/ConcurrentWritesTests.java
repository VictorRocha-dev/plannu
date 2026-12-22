package com.yelvo.plannu.planning.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.planning.internal.PlanningTestBase;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/**
 * Requests of the same workspace that race (two tabs, a double click, a retry): each rule that is "check, then write" has to
 * hold when they overlap.
 */
class ConcurrentWritesTests extends PlanningTestBase {

	private static final int ROUNDS = 4;

	private static List<Integer> inParallel(int threads, Callable<Integer> call) throws Exception {
		ExecutorService pool = Executors.newFixedThreadPool(threads);
		try {
			CountDownLatch go = new CountDownLatch(1);
			List<Future<Integer>> results = new ArrayList<>();
			for (int i = 0; i < threads; i++) {
				results.add(pool.submit(() -> {
					go.await();
					return call.call();
				}));
			}
			go.countDown();
			List<Integer> statuses = new ArrayList<>();
			for (Future<Integer> result : results) {
				statuses.add(result.get());
			}
			return statuses;
		}
		finally {
			pool.shutdownNow();
		}
	}

	private static Map<String, Object> withdrawal(long reais, String account) {
		Map<String, Object> body = new HashMap<>();
		body.put("kind", "WITHDRAWAL");
		body.put("amountCents", reais * 100);
		body.put("accountId", account);
		body.put("otherAccountId", null);
		body.put("date", "2026-12-02");
		return body;
	}

	@Test
	void parallelWithdrawalsCannotTakeMoreThanTheReserveHolds() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			ApiTestSupport api = user();
			String savings = account(api, "Poupança");
			today("2026-12-14");
			balanceOf(api, savings, 10000, "2026-12-01");
			api.call(HttpMethod.PUT, "/reserve", reserve(250, List.of(savings)));

			// R$ 100 held; four withdrawals of R$ 80 at once: only one fits.
			List<Integer> statuses = inParallel(4, () -> api.call(HttpMethod.POST, "/reserve/moves", withdrawal(80, savings))
				.andReturn().getResponse().getStatus());

			assertThat(statuses).containsOnlyOnce(201).filteredOn(s -> s != 201).containsOnly(400);
			assertThat(balance(api, savings)).isEqualTo(2000);
		}
	}

	@Test
	void parallelSavesOfAnExistingBudgetBothSucceedAndKeepEachPastMonthOnce() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			ApiTestSupport api = user();
			today("2026-09-10");
			saveBudget(api, standardBudget());
			today("2026-12-14");

			List<Integer> statuses = inParallel(3, () -> api.call(HttpMethod.PUT, "/budget",
				budget(9000, parts(part("Contas fixas", 4000), part("Dia a dia", 2000)))).andReturn().getResponse().getStatus());

			assertThat(statuses).containsOnly(200);
			// The months that closed before the change keep the plan they had.
			for (String month : List.of("2026-09", "2026-10", "2026-11")) {
				api.call(HttpMethod.GET, "/budget/months/" + month).andExpect(jsonPath("$.adjusted").value(true))
					.andExpect(jsonPath("$.totalCents").value(880000));
			}
		}
	}

}
