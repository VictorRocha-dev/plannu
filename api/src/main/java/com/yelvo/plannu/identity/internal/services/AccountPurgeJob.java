package com.yelvo.plannu.identity.internal.services;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * The clock of the deletion: wakes up every {@code plannu.account.deletion.job-interval} on every instance. Two instances do
 * not conflict, the database gives each account to one of them (see AccountPurgeService).
 */
@Component
class AccountPurgeJob {

	private static final Logger log = LoggerFactory.getLogger(AccountPurgeJob.class);

	private final AccountPurgeService purge;

	AccountPurgeJob(AccountPurgeService purge) {
		this.purge = purge;
	}

	@Scheduled(fixedDelayString = "${plannu.account.deletion.job-interval:PT5M}",
		initialDelayString = "${plannu.account.deletion.job-initial-delay:PT1M}")
	void run() {
		try {
			AccountPurgeService.Run run = purge.runOnce();
			if (run.claimed() > 0) {
				log.info("Account deletion run: {} taken, {} finished, {} waiting, {} failed", run.claimed(), run.finished(), run.waiting(), run.failed());
			}
		}
		catch (RuntimeException e) {
			// The database itself failed (the claim): nothing was taken, the next run tries again.
			log.error("Account deletion run failed ({})", e.getClass().getSimpleName());
		}
	}

}
