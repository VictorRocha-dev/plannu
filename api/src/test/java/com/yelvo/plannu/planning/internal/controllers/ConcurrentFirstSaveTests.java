package com.yelvo.plannu.planning.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.planning.internal.PlanningTestBase;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/**
 * Two first saves of the same workspace at once (two tabs, a double click) must both succeed and leave one row.
 */
class ConcurrentFirstSaveTests extends PlanningTestBase {

	private static final int ROUNDS = 5;

	private List<Integer> inParallel(Callable<Integer> call) throws Exception {
		ExecutorService pool = Executors.newFixedThreadPool(2);
		try {
			CountDownLatch go = new CountDownLatch(1);
			List<Future<Integer>> results = new ArrayList<>();
			for (int i = 0; i < 2; i++) {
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

	@Test
	void twoFirstBudgetSavesAtOnceBothSucceedAndLeaveOneBudgetWithOneSetOfParts() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			ApiTestSupport api = user();
			api.workspaceId();

			List<Integer> statuses = inParallel(() -> api.call(HttpMethod.PUT, "/budget", standardBudget()).andReturn().getResponse().getStatus());

			assertThat(statuses).containsExactly(200, 200);
			api.call(HttpMethod.GET, "/budget").andExpect(jsonPath("$.parts.length()").value(3));
		}
	}

	@Test
	void twoFirstReserveSavesAtOnceBothSucceedAndLeaveOneReserve() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			ApiTestSupport api = user();
			String account = account(api, "Poupança");

			List<Integer> statuses = inParallel(() -> api.call(HttpMethod.PUT, "/reserve", reserve(25000, List.of(account)))
				.andReturn().getResponse().getStatus());

			assertThat(statuses).containsExactly(200, 200);
			api.call(HttpMethod.GET, "/reserve").andExpect(jsonPath("$.plan.accountIds.length()").value(1));
			api.call(HttpMethod.DELETE, "/reserve");
			api.call(HttpMethod.GET, "/reserve").andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isNotFound());
		}
	}

}
