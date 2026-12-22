package com.yelvo.plannu.identity.internal.services;

import com.yelvo.plannu.identity.AccountDeletionStep;
import com.yelvo.plannu.identity.MeResponse;
import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.identity.WorkspaceRef;
import com.yelvo.plannu.identity.internal.config.AccountProperties;
import com.yelvo.plannu.identity.internal.entities.AccountMail;
import com.yelvo.plannu.identity.internal.entities.UserAccount;
import com.yelvo.plannu.identity.internal.providers.IdentityRemover;
import com.yelvo.plannu.identity.internal.repositories.UserAccountRepository;
import com.yelvo.plannu.identity.internal.rules.PersonName;
import com.yelvo.plannu.identity.internal.rules.TermsRules;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.ErrorResponseException;

/**
 * "Minha conta": the name, the terms and the deletion of the signed-in person. The deletion itself is a request here (stop what
 * charges the person, close the account, set the date) and a job later (AccountPurgeService).
 * Nothing here touches another module: what they must do comes through {@link AccountDeletionStep}.
 */
@Service
public class UserAccountService {

	private static final Logger log = LoggerFactory.getLogger(UserAccountService.class);

	private final UserAccountRepository accounts;
	private final RequestIdentityContext context;
	private final List<AccountDeletionStep> steps;
	private final IdentityRemover identityRemover;
	private final AccountProperties properties;
	private final Clock clock;
	private final ApplicationEventPublisher events;
	private final TransactionTemplate transaction;

	UserAccountService(UserAccountRepository accounts, RequestIdentityContext context, List<AccountDeletionStep> steps,
			IdentityRemover identityRemover, AccountProperties properties, Clock clock, ApplicationEventPublisher events,
			PlatformTransactionManager txManager) {
		this.accounts = accounts;
		this.context = context;
		this.steps = steps;
		this.identityRemover = identityRemover;
		this.properties = properties;
		this.clock = clock;
		this.events = events;
		this.transaction = new TransactionTemplate(txManager);
	}

	/** The signed-in person, always read again: a rename or a deletion just made must show. */
	public MeResponse me() {
		UserRef user = context.user().orElseThrow(() -> new IllegalStateException("No user bound to this request"));
		WorkspaceRef workspace = context.find().orElseThrow(() -> new IllegalStateException("No workspace bound to this request"));
		UserAccount account = accounts.find(user.id()).orElseThrow();
		String current = properties.terms().version();
		return new MeResponse(user.id(), user.email(), account.name(),
			new MeResponse.WorkspaceSummary(workspace.id(), workspace.name(), workspace.role()),
			new MeResponse.AccountSummary(account.state(), account.deletionRequestedAt(), account.deletionScheduledFor()),
			new MeResponse.TermsSummary(account.termsVersion(), account.termsAcceptedAt(), current,
				TermsRules.acceptanceRequired(account.termsVersion(), current)));
	}

	/** @param client the OAuth client the token was issued to (azp), to refuse the clients that stand for no person */
	public MeResponse rename(String name, String client) {
		refuseProtectedClient(client);
		String normalized = PersonName.normalize(name).orElseThrow(() -> ProblemException.invalid("name", "Informe seu nome."));
		accounts.rename(user().id(), normalized);
		return me();
	}

	/** Records the acceptance of the version in force. Accepting it again changes nothing (the first time is kept). */
	@Transactional
	public MeResponse acceptTerms(String version) {
		if (!properties.terms().version().equals(version.strip())) {
			throw ProblemException.conflict("Os termos foram atualizados. Recarregue a página para ler a versão atual.");
		}
		UserRef user = user();
		if (accounts.acceptTerms(user.id(), properties.terms().version(), clock.instant())) {
			// The first acceptance is what finishes creating the account: the welcome goes once, after the commit.
			events.publishEvent(AccountMail.welcome(user.email(), accounts.find(user.id()).map(UserAccount::name).orElse(null)));
		}
		return me();
	}

	/**
	 * Schedules the deletion {@code waitingPeriod} from now. Before anything is written, what acts for the person outside the database is
	 * stopped (the subscription is canceled in Asaas), so a request that fails leaves nothing scheduled and nothing half done.
	 */
	public MeResponse requestDeletion(String client) {
		refuseProtectedClient(client);
		UserRef user = user();
		if (properties.deletion().isProtected(user.email())) {
			throw AccountProblem.protectedAccount();
		}
		if (!identityRemover.configured()) {
			throw ProblemException.unavailable("A exclusão de conta não está disponível neste servidor.");
		}
		for (AccountDeletionStep step : steps) {
			try {
				step.stopOutsideActivity(user);
			}
			catch (ErrorResponseException e) {
				throw e;
			}
			catch (RuntimeException e) {
				log.warn("Account deletion refused: a step could not stop its activity ({})", e.getClass().getSimpleName());
				throw ProblemException.unavailable("Não foi possível encerrar a assinatura agora. Tente de novo em instantes.");
			}
		}
		Instant now = clock.instant();
		// The date and the e-mail are written together, after the calls to Asaas: no connection waits for them.
		transaction.executeWithoutResult(status -> {
			Instant scheduledFor = accounts.scheduleDeletion(user.id(), now, now.plus(properties.deletion().waitingPeriod()));
			events.publishEvent(AccountMail.deletionScheduled(user.email(), nameOf(user), scheduledFor));
		});
		return me();
	}

	/** Takes the deletion back; the account is as it was, apart from what was stopped (the subscription is not renewed). */
	@Transactional
	public MeResponse restore() {
		UserRef user = user();
		switch (accounts.restore(user.id())) {
			case TOO_LATE -> throw AccountProblem.deleting();
			case RESTORED -> events.publishEvent(AccountMail.restored(user.email(), nameOf(user)));
			case NOT_SCHEDULED -> {
			}
		}
		return me();
	}

	private void refuseProtectedClient(String client) {
		if (properties.isProtectedClient(client)) {
			throw AccountProblem.protectedAccount();
		}
	}

	private String nameOf(UserRef user) {
		return accounts.find(user.id()).map(UserAccount::name).orElse(user.name());
	}

	private UserRef user() {
		return context.user().orElseThrow(() -> new IllegalStateException("No user bound to this request"));
	}

}
