package com.yelvo.plannu.investments.internal.entities;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * An account that holds investments.
 */
@Entity
@Table(name = "investment_accounts")
public class InvestmentAccount {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	public UUID accountId;

	protected InvestmentAccount() {
	}

	public InvestmentAccount(UUID accountId) {
		this.accountId = accountId;
	}

}
