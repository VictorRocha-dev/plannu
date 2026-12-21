package com.yelvo.plannu.agenda.internal.entities;

import com.yelvo.plannu.agenda.internal.dto.AppointmentRepeat;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

@Entity
@Table(name = "appointments")
public class Appointment {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	public String title;

	public String location;

	/** The first occurrence. */
	public LocalDate date;

	/** HH:MM. */
	public String timeOfDay;

	@Enumerated(EnumType.STRING)
	public AppointmentRepeat repeatKind;

	Instant createdAt = Instant.now();

	protected Appointment() {
	}

	public Appointment(String title, String location, LocalDate date, String timeOfDay, AppointmentRepeat repeat) {
		this.title = title;
		this.location = location;
		this.date = date;
		this.timeOfDay = timeOfDay;
		this.repeatKind = repeat;
	}

}
