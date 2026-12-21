package com.yelvo.plannu.agenda.internal.entities;

import jakarta.persistence.Embeddable;
import java.time.LocalDate;
import java.util.UUID;

@Embeddable
public record AppointmentDoneId(UUID appointmentId, LocalDate date) {
}
