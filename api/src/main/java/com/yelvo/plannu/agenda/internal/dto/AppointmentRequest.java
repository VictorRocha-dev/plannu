package com.yelvo.plannu.agenda.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

@Schema(description = "An appointment, or the whole series of a repeating one.")
public record AppointmentRequest(
	@NotBlank(message = "Informe o que é o compromisso.") @Size(max = 200, message = ValidationMessages.INVALID_INPUT) String title,
	@Size(max = 200, message = ValidationMessages.INVALID_INPUT) String location,
	@Schema(description = "The first occurrence.") @NotNull(message = "Data inválida.") LocalDate date,
	@Schema(description = "HH:MM, 24 hours.", example = "14:30")
	@NotNull(message = "Hora inválida.")
	@Pattern(regexp = "^([01][0-9]|2[0-3]):[0-5][0-9]$", message = "Hora inválida.") String time,
	@NotNull(message = "Repetição inválida.") AppointmentRepeat repeat) {
}
