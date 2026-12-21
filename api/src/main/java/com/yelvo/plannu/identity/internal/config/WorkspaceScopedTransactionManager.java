package com.yelvo.plannu.identity.internal.config;

import com.yelvo.plannu.identity.internal.services.RequestIdentityContext;
import jakarta.persistence.EntityManagerFactory;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import org.springframework.jdbc.datasource.ConnectionHolder;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Scopes every database transaction to the current workspace, so Postgres Row Level Security can filter by it.
 *
 * Why the transaction manager: set_config(..., true) is transaction-local, which is exactly what the ADR demands
 * (a plain SET would outlive the transaction and leak the tenant to the next request that borrows the pooled
 * connection). The only place that runs once per transaction, right after the connection is bound and before any
 * statement of the caller, and for JPA and JdbcClient alike (they share the connection), is doBegin. Alternatives
 * rejected: a DataSource proxy (cannot know when a transaction starts, so it would use session-level SET and need
 * a reset on return), AOP on @Transactional (misses programmatic transactions and Spring Data repository calls) and
 * Hibernate's multi-tenant connection provider (not used with the discriminator strategy that @TenantId implements).
 * With no workspace the value is empty and every policy matches nothing: unscoped code sees no tenant data.
 * A statement run outside any transaction is not scoped either, so RLS also hides everything from it.
 */
class WorkspaceScopedTransactionManager extends JpaTransactionManager {

	private static final String SET_WORKSPACE = "SELECT set_config('app.workspace_id', ?, true)";

	private final transient RequestIdentityContext context;

	WorkspaceScopedTransactionManager(EntityManagerFactory entityManagerFactory, RequestIdentityContext context) {
		super(entityManagerFactory);
		this.context = context;
	}

	@Override
	protected void doBegin(Object transaction, TransactionDefinition definition) {
		super.doBegin(transaction, definition);
		try {
			setWorkspace(connectionOf(transaction));
		}
		catch (SQLException e) {
			doCleanupAfterCompletion(transaction);
			throw new CannotCreateTransactionException("Could not scope the transaction to the workspace", e);
		}
	}

	private Connection connectionOf(Object transaction) {
		ConnectionHolder holder = (ConnectionHolder) TransactionSynchronizationManager.getResource(getDataSource());
		if (holder == null) {
			doCleanupAfterCompletion(transaction);
			throw new CannotCreateTransactionException("No JDBC connection bound to the transaction");
		}
		return holder.getConnection();
	}

	private void setWorkspace(Connection connection) throws SQLException {
		try (PreparedStatement statement = connection.prepareStatement(SET_WORKSPACE)) {
			statement.setString(1, context.tenantId().map(Object::toString).orElse(""));
			statement.execute();
		}
	}

}
