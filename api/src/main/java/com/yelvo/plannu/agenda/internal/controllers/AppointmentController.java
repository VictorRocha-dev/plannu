package com.yelvo.plannu.agenda.internal.controllers;

import com.yelvo.plannu.agenda.internal.dto.AppointmentRequest;
import com.yelvo.plannu.agenda.internal.dto.AppointmentResponse;
import com.yelvo.plannu.agenda.internal.dto.DoneRequest;
import com.yelvo.plannu.agenda.internal.dto.OccurrenceResponse;
import com.yelvo.plannu.agenda.internal.services.AppointmentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/appointments")
@Tag(name = "Agenda")
@ApiResponse(responseCode = "400", description = "Invalid body or business rule; field errors under \"errors\"",
	content = @Content(mediaType = "application/problem+json"))
class AppointmentController {

	private final AppointmentService appointments;

	AppointmentController(AppointmentService appointments) {
		this.appointments = appointments;
	}

	@GetMapping
	@Operation(summary = "List the occurrences of a period",
		description = "Every occurrence between from and to (both included), by day and time, with its done mark. "
			+ "A repeating appointment appears once per occurrence. At most two years.")
	List<OccurrenceResponse> list(
			@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
			@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
		return appointments.list(from, to);
	}

	@PostMapping
	@Operation(summary = "Create an appointment")
	@ApiResponse(responseCode = "201", description = "Created; Location points at the new appointment")
	ResponseEntity<AppointmentResponse> create(@Valid @RequestBody AppointmentRequest request) {
		AppointmentResponse created = appointments.create(request);
		return ResponseEntity.created(URI.create("/appointments/" + created.id())).body(created);
	}

	@PutMapping("/{id}")
	@Operation(summary = "Replace an appointment", description = "Changes the whole series. A single appointment carries its "
		+ "done mark when it moves; a series keeps only the marks on dates it still has.")
	@ApiResponse(responseCode = "404", description = "No such appointment in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	AppointmentResponse update(@PathVariable UUID id, @Valid @RequestBody AppointmentRequest request) {
		return appointments.update(id, request);
	}

	@PutMapping("/{id}/occurrences/{date}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "Mark one occurrence as done or pending again",
		description = "The other dates of the series stay as they are. Marking twice is not an error.")
	@ApiResponse(responseCode = "404", description = "No such appointment in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	void setDone(@PathVariable UUID id,
			@PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
			@Valid @RequestBody DoneRequest request) {
		appointments.setDone(id, date, request.done());
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "Delete an appointment", description = "With all its occurrences.")
	@ApiResponse(responseCode = "404", description = "No such appointment in the workspace",
		content = @Content(mediaType = "application/problem+json"))
	void delete(@PathVariable UUID id) {
		appointments.delete(id);
	}

}
