package com.yelvo.plannu.demo.internal.services;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * When the demo is switched on: prepares the example account as the server starts (off the start-up thread, so a slow
 * market never delays the health check) and again every night, so it always ends today. It exists only with
 * {@code plannu.demo.enabled=true}.
 */
@Component
@ConditionalOnProperty(name = "plannu.demo.enabled", havingValue = "true")
class DemoRefreshJob {

	private static final Logger log = LoggerFactory.getLogger(DemoRefreshJob.class);

	private final DemoAccountService account;

	DemoRefreshJob(DemoAccountService account) {
		this.account = account;
	}

	private volatile Thread starting;

	@EventListener(ApplicationReadyEvent.class)
	void onStart() {
		starting = Thread.ofVirtual().name("demo-refresh").start(this::run);
	}

	/** Waits for the refresh that began with the server (the tests do not want it in the middle of what they check). */
	void awaitStart() throws InterruptedException {
		Thread thread = starting;
		if (thread != null) {
			thread.join();
		}
	}

	@Scheduled(cron = "${plannu.demo.refresh-cron:0 30 3 * * *}", zone = "America/Sao_Paulo")
	void nightly() {
		run();
	}

	void run() {
		try {
			account.refresh();
			log.info("Demo account refreshed");
		}
		catch (RuntimeException e) {
			// The account of the day before stays: a failed night leaves the demo a day old, never broken.
			log.error("Demo account could not be refreshed", e);
		}
	}

}
