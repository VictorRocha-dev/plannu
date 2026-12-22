package com.yelvo.plannu.identity.internal.services;

import com.yelvo.plannu.identity.UserProvisioning;
import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.identity.WorkspaceRef;
import com.yelvo.plannu.identity.internal.entities.UserAccount;
import com.yelvo.plannu.identity.internal.repositories.UserAccountRepository;
import com.yelvo.plannu.identity.internal.repositories.IdentityRepository;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Turns a validated token into the user and workspace a request works for.
 */
@Service
public class IdentityService implements UserProvisioning {

	private final IdentityRepository repository;
	private final UserAccountRepository accounts;
	private final RequestIdentityContext context;
	private final TransactionTemplate transactions;

	private record Membership(Optional<WorkspaceRef> workspace, UserAccount account) {
	}

	IdentityService(IdentityRepository repository, UserAccountRepository accounts, RequestIdentityContext context,
			PlatformTransactionManager txManager) {
		this.repository = repository;
		this.accounts = accounts;
		this.context = context;
		this.transactions = new TransactionTemplate(txManager);
	}

	@Override
	public UserRef provision(String subject, String email, String name) {
		return transactions.execute(status -> repository.provisionUser(subject, email, name)).user();
	}

	/**
	 * @param requestedWorkspaceId the X-Workspace-Id header, or empty for the personal workspace
	 * @throws WorkspaceAccessDeniedException when the user is not a member of the requested workspace
	 */
	public RequestIdentity resolve(String subject, String email, String name, Optional<UUID> requestedWorkspaceId) {
		// No workspace yet: this transaction runs unscoped and only reaches the provisioning function.
		IdentityRepository.ProvisionedUser provisioned = transactions.execute(status -> repository.provisionUser(subject, email, name));

		UUID target = requestedWorkspaceId.orElse(provisioned.personalWorkspaceId());
		// Scope the session to the candidate workspace: the membership row is only visible if the user really is in it.
		// The account (terms, deletion) is read in the same transaction: one round trip more, no second transaction per request.
		Membership membership = context.callIn(target, () -> transactions.execute(status -> new Membership(
			repository.findMembership(provisioned.user().id(), target),
			accounts.find(provisioned.user().id()).orElseThrow())));
		WorkspaceRef workspace = membership.workspace().orElseThrow(() -> new WorkspaceAccessDeniedException(target));
		return new RequestIdentity(provisioned.user(), workspace, membership.account());
	}

}
