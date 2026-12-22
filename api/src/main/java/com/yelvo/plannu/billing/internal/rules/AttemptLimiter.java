package com.yelvo.plannu.billing.internal.rules;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;

/**
 * At most {@code max} attempts per key (an account, an IP address, everything) in a sliding window: the brake on someone trying many cards through an account
 * (card testing). In memory, per server instance; a restart forgets it, which only gives a few extra attempts.
 */
public final class AttemptLimiter {

	private static final int MAX_KEYS = 50_000;

	private final int max;
	private final Duration window;
	private final ConcurrentHashMap<String, Deque<Instant>> attempts = new ConcurrentHashMap<>();

	public AttemptLimiter(int max, Duration window) {
		this.max = max;
		this.window = window;
	}

	/** Counts an attempt and says whether it may go ahead. */
	public boolean tryAcquire(String key, Instant now) {
		if (attempts.size() >= MAX_KEYS) {
			attempts.clear();
		}
		boolean[] allowed = { false };
		attempts.compute(key, (ignored, queue) -> {
			Deque<Instant> recent = queue == null ? new ArrayDeque<>() : queue;
			while (!recent.isEmpty() && !recent.peekFirst().isAfter(now.minus(window))) {
				recent.pollFirst();
			}
			if (recent.size() < max) {
				recent.addLast(now);
				allowed[0] = true;
			}
			return recent;
		});
		return allowed[0];
	}

}
