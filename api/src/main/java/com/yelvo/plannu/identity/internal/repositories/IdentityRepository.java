package com.yelvo.plannu.identity.internal.repositories;

import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.identity.WorkspaceRef;
import com.yelvo.plannu.identity.WorkspaceRole;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Plain SQL on purpose: provisioning is a database function (SECURITY DEFINER, see V2__identity.sql) and the
 * membership check relies on Row Level Security, neither of which an entity mapping would express.
 */
@Repository
public class IdentityRepository {

	public record ProvisionedUser(UserRef user, UUID personalWorkspaceId) {
	}

	private final JdbcClient jdbc;

	IdentityRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/**
	 * Returns the user of this Keycloak subject, creating the user and a personal workspace on the first call.
	 */
	public ProvisionedUser provisionUser(String subject, String email, String name) {
		return jdbc.sql("SELECT user_id, email, name, personal_workspace_id FROM identity_provision_user(:subject, :email, :name)")
			.param("subject", subject)
			.param("email", email)
			.param("name", name)
			.query((rs, row) -> new ProvisionedUser(
				new UserRef(rs.getObject("user_id", UUID.class), rs.getString("email"), rs.getString("name"),
					rs.getObject("personal_workspace_id", UUID.class)),
				rs.getObject("personal_workspace_id", UUID.class)))
			.single();
	}

	/**
	 * The user's membership in the workspace the transaction is scoped to (Row Level Security hides every other one).
	 */
	public Optional<WorkspaceRef> findMembership(UUID userId, UUID workspaceId) {
		return jdbc.sql("""
				SELECT w.id, w.name, m.role
				FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id
				WHERE m.user_id = :user AND m.workspace_id = :workspace
				""")
			.param("user", userId)
			.param("workspace", workspaceId)
			.query((rs, row) -> new WorkspaceRef(rs.getObject("id", UUID.class), rs.getString("name"),
				WorkspaceRole.valueOf(rs.getString("role"))))
			.optional();
	}

}
