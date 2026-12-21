package com.yelvo.plannu.planning.internal.entities;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * An account whose balance counts toward the reserve.
 */
@Entity
@Table(name = "reserve_accounts")
public class ReserveAccount {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	public UUID accountId;

	protected ReserveAccount() {
	}

	public ReserveAccount(UUID accountId) {
		this.accountId = accountId;
	}

}
