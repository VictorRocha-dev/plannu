package com.yelvo.plannu.identity.internal;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import java.util.UUID;
import org.hibernate.annotations.TenantId;

/**
 * Stand-in for a future workspace-scoped entity (accounts, transactions...).
 */
@Entity
class ProbeNote {

	@Id
	@GeneratedValue
	UUID id;

	@TenantId
	UUID workspaceId;

	String text;

	protected ProbeNote() {
	}

	ProbeNote(String text) {
		this.text = text;
	}

}
