package com.yelvo.plannu.billing.internal.repositories;

import com.yelvo.plannu.billing.CourtesyGrant;
import com.yelvo.plannu.billing.SubscriptionStatus;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The courtesy grants, reached only through the SECURITY DEFINER functions of V12__courtesy_grants.sql: the app role has no
 * privilege on the table itself. No transaction is opened, so no workspace is bound (a grant belongs to no workspace).
 */
@Repository
public class CourtesyRepository {

	/** An active grant; endsOn is null when it has no end. */
	public record Active(LocalDate endsOn) {
	}

	private final JdbcClient jdbc;

	CourtesyRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public Optional<Active> activeFor(String normalizedEmail) {
		return jdbc.sql("SELECT ends_on FROM billing_courtesy_ends(:email)").param("email", normalizedEmail)
			.query((rs, row) -> new Active(rs.getObject("ends_on", LocalDate.class))).optional();
	}

	public List<CourtesyGrant> list() {
		return jdbc.sql("SELECT * FROM admin_courtesy_grants()").query((rs, row) -> {
			String paid = rs.getString("paid_status");
			return new CourtesyGrant(rs.getObject("id", UUID.class), rs.getString("email"), rs.getString("remark"),
				rs.getObject("ends_on", LocalDate.class), rs.getObject("granted_at", OffsetDateTime.class).toInstant(),
				rs.getString("granted_by"), rs.getBoolean("has_account"), paid != null, rs.getBoolean("active"),
				paid == null ? null : SubscriptionStatus.valueOf(paid), rs.getObject("paid_until", LocalDate.class));
		}).list();
	}

	public UUID grant(String normalizedEmail, String remark, LocalDate endsOn, String by) {
		return jdbc.sql("SELECT admin_courtesy_grant(:email, :remark, :ends, :by)").param("email", normalizedEmail)
			.param("remark", remark).param("ends", endsOn).param("by", by).query(UUID.class).single();
	}

	public boolean revoke(UUID id) {
		return jdbc.sql("SELECT admin_courtesy_revoke(:id)").param("id", id).query(Boolean.class).single();
	}


}
