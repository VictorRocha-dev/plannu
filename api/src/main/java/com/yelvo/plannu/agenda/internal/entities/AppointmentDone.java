package com.yelvo.plannu.agenda.internal.entities;

import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.TenantId;

/**
 * The done mark of one occurrence of an appointment.
 */
@Entity
@Table(name = "appointment_done")
public class AppointmentDone {

	@EmbeddedId
	public AppointmentDoneId id;

	@TenantId
	UUID workspaceId;

	protected AppointmentDone() {
	}

}
