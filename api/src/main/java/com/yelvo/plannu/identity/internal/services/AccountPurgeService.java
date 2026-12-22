package com.yelvo.plannu.identity.internal.services;

import com.yelvo.plannu.identity.AccountDeletionStep;
import com.yelvo.plannu.identity.WorkspaceDataEraser;
import com.yelvo.plannu.identity.internal.config.AccountProperties;
import com.yelvo.plannu.identity.internal.entities.AccountMail;
import com.yelvo.plannu.identity.internal.entities.DueDeletion;
import com.yelvo.plannu.identity.internal.providers.IdentityRemover;
import com.yelvo.plannu.identity.internal.repositories.UserAccountRepository;
import com.yelvo.plannu.identity.internal.rules.DeletionRules;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Deletes the accounts whose date has come. Each run takes the accounts that are due (the database hands each to one run only,
 * and a run that crashed is resumed once its lease ends) and walks them through the steps below. Every step can be repeated, and
 * their order is what makes a failure safe: the account row, which holds the way back to the login and to the work left, is
 * the last thing deleted, in the same transaction as the workspace rows that point to it.
 * <ol>
 * <li>stop what acts for the person outside (Asaas: no new charge);
 * <li>remove the login from Keycloak, then wait {@code tokenGrace} for the tokens it issued to expire;
 * <li>let each module close the person's own records (billing keeps what the law requires, stripped of who it was);
 * <li>for each workspace nobody else shares, let each module erase its rows, one transaction each, in the order of the foreign keys;
 * <li>one transaction: hand over the workspaces others share (the last owner rule is in the database function), delete the
 * workspaces and the account, write the audit line.
 * </ol>
 * A failure (Keycloak or Asaas down, a database error) is recorded on the account with a short code, never a message, and the
 * account is taken again after a wait that doubles up to a limit. Nothing is ever left half deleted without that record.
 * Logs name a deletion by its random reference only, never by the person.
 */
@Service
public class AccountPurgeService {

	private static final Logger log = LoggerFactory.getLogger(AccountPurgeService.class);

	/** What one run did. */
	public record Run(int claimed, int finished, int waiting, int failed) {
	}

	private enum Outcome {
		FINISHED, WAITING
	}

	private final UserAccountRepository accounts;
	private final List<AccountDeletionStep> steps;
	private final List<WorkspaceDataEraser> erasers;
	private final IdentityRemover identityRemover;
	private final RequestIdentityContext scope;
	private final TransactionTemplate transactions;
	private final AccountProperties properties;
	private final Clock clock;
	private final ApplicationEventPublisher events;

	AccountPurgeService(UserAccountRepository accounts, List<AccountDeletionStep> steps, List<WorkspaceDataEraser> erasers,
			IdentityRemover identityRemover, RequestIdentityContext scope, PlatformTransactionManager txManager,
			AccountProperties properties, Clock clock, ApplicationEventPublisher events) {
		this.accounts = accounts;
		this.steps = steps;
		this.erasers = erasers;
		this.identityRemover = identityRemover;
		this.scope = scope;
		this.transactions = new TransactionTemplate(txManager);
		this.properties = properties;
		this.clock = clock;
		this.events = events;
	}

	/** One run of the job: takes what is due and works on it. Safe to call from several instances at once. */
	public Run runOnce() {
		AccountProperties.Deletion settings = properties.deletion();
		Instant now = clock.instant();
		List<DueDeletion> due = accounts.claimDue(now, settings.batchSize(), settings.lease().toSeconds());
		int finished = 0;
		int waiting = 0;
		int failed = 0;
		for (DueDeletion deletion : due) {
			try {
				switch (purge(deletion, settings)) {
					case FINISHED -> finished++;
					case WAITING -> waiting++;
				}
			}
			catch (RuntimeException e) {
				failed++;
				fail(deletion, e, settings);
			}
		}
		return new Run(due.size(), finished, waiting, failed);
	}

	private Outcome purge(DueDeletion deletion, AccountProperties.Deletion settings) {
		for (AccountDeletionStep step : steps) {
			step.stopOutsideActivity(deletion.user());
		}
		if (deletion.identityRemovedAt() == null) {
			identityRemover.remove(deletion.subject());
			Instant now = clock.instant();
			Instant rowsGoAt = now.plus(settings.tokenGrace());
			accounts.markIdentityRemoved(deletion.user().id(), now, rowsGoAt);
			log.info("Account deletion {}: login removed, data goes after {}", deletion.reference(), rowsGoAt);
			return Outcome.WAITING;
		}
		for (AccountDeletionStep step : steps) {
			step.closeRecords(deletion.user());
		}
		for (UUID workspaceId : accounts.workspacesToErase(deletion.user().id())) {
			for (WorkspaceDataEraser eraser : erasers) {
				scope.callIn(workspaceId, () -> transactions.execute(status -> {
					eraser.erase(workspaceId);
					return null;
				}));
			}
		}
		// The "deleted" e-mail is published in the transaction that deletes the account: it exists if and only if the deletion
		// happened, and it holds the address because the account will not be there to look it up.
		transactions.executeWithoutResult(status -> {
			if (accounts.finishDeletion(deletion.user().id(), clock.instant()).isPresent()) {
				events.publishEvent(AccountMail.deleted(deletion.user().email(), deletion.user().name()));
			}
		});
		log.info("Account deletion {}: done after {} attempt(s)", deletion.reference(), deletion.attempts());
		return Outcome.FINISHED;
	}

	/** Records the failure on the account (a class name, which holds no personal data) and when to try again. */
	private void fail(DueDeletion deletion, RuntimeException e, AccountProperties.Deletion settings) {
		String code = e.getClass().getSimpleName();
		Duration delay = DeletionRules.retryDelay(deletion.attempts(), settings.retryBase(), settings.retryMax());
		Instant retryAt = clock.instant().plus(delay);
		log.warn("Account deletion {}: attempt {} failed ({}), trying again after {}", deletion.reference(), deletion.attempts(), code, retryAt);
		accounts.recordFailure(deletion.user().id(), code, retryAt);
	}

}
