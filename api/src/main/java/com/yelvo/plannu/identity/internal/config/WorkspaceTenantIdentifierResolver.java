package com.yelvo.plannu.identity.internal.config;

import com.yelvo.plannu.identity.internal.services.RequestIdentityContext;
import java.util.UUID;
import org.hibernate.context.spi.CurrentTenantIdentifierResolver;

/**
 * Gives Hibernate the workspace for entities annotated with @TenantId: it fills workspace_id on insert and adds the
 * filter to every query. Without a workspace it answers an id nobody has, so nothing matches and an insert is
 * refused by the database policy, instead of failing in places that touch only global tables (event publication).
 */
class WorkspaceTenantIdentifierResolver implements CurrentTenantIdentifierResolver<UUID> {

	static final UUID NO_WORKSPACE = new UUID(0L, 0L);

	private final RequestIdentityContext context;

	WorkspaceTenantIdentifierResolver(RequestIdentityContext context) {
		this.context = context;
	}

	@Override
	public UUID resolveCurrentTenantIdentifier() {
		return context.tenantId().orElse(NO_WORKSPACE);
	}

	@Override
	public boolean validateExistingCurrentSessions() {
		return true;
	}

}
