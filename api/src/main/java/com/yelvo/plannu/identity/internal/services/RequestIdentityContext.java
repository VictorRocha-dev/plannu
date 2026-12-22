package com.yelvo.plannu.identity.internal.services;

import com.yelvo.plannu.identity.CurrentWorkspace;
import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.identity.WorkspaceRef;
import com.yelvo.plannu.identity.WorkspaceScope;
import com.yelvo.plannu.identity.internal.entities.UserAccount;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.stereotype.Component;

/**
 * Holds who and which workspace the thread is serving. One request is one thread (virtual threads included), so a
 * ThreadLocal is enough; the interceptor always clears it when the request ends.
 * Besides the resolved identity there is a bare "tenant" slot, used while the membership itself is being checked:
 * the workspace must already scope the database session before we know whether the user may use it.
 */
@Component
public class RequestIdentityContext implements CurrentWorkspace, WorkspaceScope {

	private final ThreadLocal<RequestIdentity> identity = new ThreadLocal<>();
	private final ThreadLocal<UUID> tenant = new ThreadLocal<>();

	public void bind(RequestIdentity resolved) {
		identity.set(resolved);
		tenant.set(resolved.workspace().id());
	}

	public void clear() {
		identity.remove();
		tenant.remove();
	}

	/**
	 * Workspace the database session must be scoped to right now, or empty when none.
	 */
	public Optional<UUID> tenantId() {
		return Optional.ofNullable(tenant.get());
	}

	@Override
	public <T> T callIn(UUID workspaceId, Supplier<T> action) {
		UUID previous = tenant.get();
		tenant.set(workspaceId);
		try {
			return action.get();
		}
		finally {
			if (previous == null) {
				tenant.remove();
			}
			else {
				tenant.set(previous);
			}
		}
	}

	@Override
	public Optional<WorkspaceRef> find() {
		return Optional.ofNullable(identity.get()).map(RequestIdentity::workspace);
	}

	public Optional<UserRef> user() {
		return Optional.ofNullable(identity.get()).map(RequestIdentity::user);
	}

	/** The account of the user of the request, as it was when the request began. */
	public Optional<UserAccount> account() {
		return Optional.ofNullable(identity.get()).map(RequestIdentity::account);
	}

}
