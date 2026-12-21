package com.yelvo.plannu.planning.internal.entities;

import com.yelvo.plannu.planning.internal.dto.PlanMode;
import com.yelvo.plannu.planning.internal.dto.YieldKind;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;
import org.hibernate.type.SqlTypes;

/**
 * The emergency reserve of a workspace: a target, how it yields and how the user plans to reach it. A workspace has
 * at most one. The accounts it counts are {@link ReserveAccount} rows.
 */
@Entity
@Table(name = "reserves")
public class Reserve {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	public long targetCents;

	/** Money kept outside the linked accounts. */
	public long extraCents;

	@Enumerated(EnumType.STRING)
	public YieldKind yieldKind;

	/** Share of the CDI, for CDI: 1 = 100%. */
	public double cdiShare;

	/** CDI a year as a fraction. */
	public double cdiRate;

	/** Rate a year as a fraction, for FIXED. */
	public double fixedRate;

	@Enumerated(EnumType.STRING)
	public PlanMode planMode;

	public long monthlyCents;

	/** "YYYY-MM", for plan mode DATE. */
	public String targetMonth;

	/** Custom steps; null = generated from the target. */
	@JdbcTypeCode(SqlTypes.ARRAY)
	public long[] milestones;

	/** Highest milestone already celebrated. */
	public long celebratedCents;

	/** Yield is counted from the day after this one. */
	public LocalDate yieldSince;

	public Instant createdAt = Instant.now();

	protected Reserve() {
	}

	public Reserve(LocalDate yieldSince) {
		this.yieldSince = yieldSince;
	}

}
