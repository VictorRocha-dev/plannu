package com.yelvo.plannu.agenda.internal.dto;

import com.yelvo.plannu.agenda.internal.entities.Appointment;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.UUID;

@Schema(description = "One occurrence of an appointment, with its done mark.")
public record OccurrenceResponse(UUID id, String title, @Schema(nullable = true) String location,
		@Schema(description = "The first occurrence of the series.") LocalDate date, @Schema(example = "14:30") String time,
		AppointmentRepeat repeat, LocalDate occurrenceDate, boolean done) {

	public static OccurrenceResponse of(Appointment appointment, LocalDate occurrenceDate, boolean done) {
		return new OccurrenceResponse(appointment.id, appointment.title, appointment.location, appointment.date,
			appointment.timeOfDay, appointment.repeatKind, occurrenceDate, done);
	}

}
