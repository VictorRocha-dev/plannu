package com.yelvo.plannu.preferences.internal.entities;

import com.yelvo.plannu.preferences.internal.dto.ListOrder;
import com.yelvo.plannu.preferences.internal.dto.OnboardingStatus;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * The display preferences of a workspace. A workspace has at most one row; without it the defaults apply.
 */
@Entity
@Table(name = "preferences")
public class WorkspacePreferences {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	@Enumerated(EnumType.STRING)
	public ListOrder transactionsOrder;

	public boolean dailyBalance;

	@Enumerated(EnumType.STRING)
	public OnboardingStatus onboardingStatus;

	protected WorkspacePreferences() {
	}

}
