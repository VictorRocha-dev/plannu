package com.yelvo.plannu.agenda.internal.dto;

import com.yelvo.plannu.agenda.internal.entities.Appointment;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.UUID;

@Schema(description = "An appointment: one row per series, its occurrences are worked out when listed.")
public record AppointmentResponse(UUID id, String title, @Schema(nullable = true) String location,
		@Schema(description = "The first occurrence.") LocalDate date, @Schema(example = "14:30") String time,
		AppointmentRepeat repeat) {

	public static AppointmentResponse from(Appointment appointment) {
		return new AppointmentResponse(appointment.id, appointment.title, appointment.location, appointment.date,
			appointment.timeOfDay, appointment.repeatKind);
	}

}
