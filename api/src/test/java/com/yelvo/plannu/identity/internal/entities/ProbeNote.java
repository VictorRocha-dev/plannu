package com.yelvo.plannu.identity.internal.entities;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import java.util.UUID;
import org.hibernate.annotations.TenantId;

/**
 * Stand-in for a future workspace-scoped entity (accounts, transactions...).
 */
@Entity
public class ProbeNote {

	@Id
	@GeneratedValue
	UUID id;

	@TenantId
	public UUID workspaceId;

	public String text;

	protected ProbeNote() {
	}

	public ProbeNote(String text) {
		this.text = text;
	}

}
