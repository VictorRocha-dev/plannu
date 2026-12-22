package com.yelvo.plannu.admin.internal.services;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Times every request into one Micrometer timer (with its 95th percentile) and counts the ones that failed on the server's side
 * (5xx or an exception). A single meter with no tags, because a percentile cannot be added up across tags the way Spring's own
 * per-route {@code http.server.requests} would need. Read by {@link ServerStatsService}.
 */
@Component
public class RequestMetrics extends OncePerRequestFilter {

	static final double PERCENTILE = 0.95;

	private final Timer timer;
	private final Counter errors;

	RequestMetrics(MeterRegistry registry) {
		this.timer = Timer.builder("plannu.http.requests").description("Every request of the API")
			.publishPercentiles(PERCENTILE).distributionStatisticExpiry(Duration.ofMinutes(30)).register(registry);
		this.errors = Counter.builder("plannu.http.errors").description("Requests that failed on the server").register(registry);
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		long start = System.nanoTime();
		boolean failed = false;
		try {
			chain.doFilter(request, response);
			failed = response.getStatus() >= 500;
		}
		catch (ServletException | IOException | RuntimeException e) {
			failed = true;
			throw e;
		}
		finally {
			timer.record(System.nanoTime() - start, TimeUnit.NANOSECONDS);
			if (failed) {
				errors.increment();
			}
		}
	}

	long count() {
		return timer.count();
	}

	long errors() {
		return (long) errors.count();
	}

	double meanMillis() {
		return timer.mean(TimeUnit.MILLISECONDS);
	}

	/** The 95th percentile of the recent requests, or null before the first. */
	Double p95Millis() {
		if (timer.count() == 0) {
			return null;
		}
		for (var point : timer.takeSnapshot().percentileValues()) {
			if (point.percentile() == PERCENTILE) {
				return point.value(TimeUnit.MILLISECONDS);
			}
		}
		return null;
	}

}
