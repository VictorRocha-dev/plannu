package com.yelvo.plannu.agenda.internal.services;

import com.yelvo.plannu.agenda.internal.dto.AppointmentRepeat;
import com.yelvo.plannu.agenda.internal.dto.AppointmentRequest;
import com.yelvo.plannu.agenda.internal.dto.AppointmentResponse;
import com.yelvo.plannu.agenda.internal.dto.OccurrenceResponse;
import com.yelvo.plannu.agenda.internal.entities.Appointment;
import com.yelvo.plannu.agenda.internal.entities.AppointmentDoneId;
import com.yelvo.plannu.agenda.internal.repositories.AppointmentDoneRepository;
import com.yelvo.plannu.agenda.internal.repositories.AppointmentRepository;
import com.yelvo.plannu.agenda.internal.rules.Occurrences;
import com.yelvo.plannu.shared.time.PlausibleDates;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The appointments of the agenda: port of the old appointments.ts. A series is one row; its occurrences are computed
 * when listed and a done mark is kept for each one.
 */
@Service
@Transactional
public class AppointmentService {

	private static final String NOT_FOUND = "Compromisso não encontrado.";
	/** The agenda shows about six weeks; a longer period would only be a way to make the server loop. */
	static final long MAX_DAYS = 800;

	private final AppointmentRepository appointments;
	private final AppointmentDoneRepository done;

	AppointmentService(AppointmentRepository appointments, AppointmentDoneRepository done) {
		this.appointments = appointments;
		this.done = done;
	}

	/** The occurrences between two dates (both included) by day and time, with their done marks. */
	@Transactional(readOnly = true)
	public List<OccurrenceResponse> list(LocalDate from, LocalDate to) {
		checkDate(from);
		checkDate(to);
		if (to.isBefore(from) || ChronoUnit.DAYS.between(from, to) > MAX_DAYS) {
			throw ProblemException.invalid("to", "Escolha um período de até dois anos.");
		}
		Set<AppointmentDoneId> marks = new HashSet<>();
		done.findBetween(from, to).forEach(mark -> marks.add(mark.id));
		return appointments.findThatMayOccur(from, to, AppointmentRepeat.NONE).stream()
			.flatMap(a -> Occurrences.between(a.date, a.repeatKind, from, to).stream()
				.map(day -> OccurrenceResponse.of(a, day, marks.contains(new AppointmentDoneId(a.id, day)))))
			.sorted(Comparator.comparing(OccurrenceResponse::occurrenceDate).thenComparing(OccurrenceResponse::time))
			.toList();
	}

	/** One appointment (the series, not an occurrence). */
	@Transactional(readOnly = true)
	public AppointmentResponse get(UUID id) {
		return AppointmentResponse.from(find(id));
	}

	public AppointmentResponse create(AppointmentRequest in) {
		checkDate(in.date());
		return AppointmentResponse.from(appointments.save(new Appointment(in.title().trim(), blankToNull(in.location()),
			in.date(), in.time(), in.repeat())));
	}

	/** Updates the whole series. */
	public AppointmentResponse update(UUID id, AppointmentRequest in) {
		checkDate(in.date());
		Appointment appointment = find(id);
		LocalDate beforeDate = appointment.date;
		AppointmentRepeat beforeRepeat = appointment.repeatKind;
		appointment.title = in.title().trim();
		appointment.location = blankToNull(in.location());
		appointment.date = in.date();
		appointment.timeOfDay = in.time();
		appointment.repeatKind = in.repeat();
		if (!beforeDate.equals(in.date()) || beforeRepeat != in.repeat()) {
			realignDone(appointment, beforeRepeat, in);
		}
		return AppointmentResponse.from(appointment);
	}

	/** Marks one occurrence as done or pending again; the other dates of the series stay as they are. */
	public void setDone(UUID id, LocalDate date, boolean isDone) {
		checkDate(date);
		Appointment appointment = find(id);
		if (!Occurrences.occursOn(appointment.date, appointment.repeatKind, date)) {
			throw ProblemException.invalid("date", "Este compromisso não acontece nessa data.");
		}
		if (isDone) {
			done.mark(id, date);
		}
		else {
			done.unmark(id, date);
		}
	}

	/** Deletes the appointment with all its occurrences (their done marks go with it, by a database rule). */
	public void delete(UUID id) {
		appointments.delete(find(id));
	}

	/**
	 * After a date or repeat change: a single appointment carries its done mark; a series drops the marks on dates
	 * it no longer has.
	 */
	private void realignDone(Appointment appointment, AppointmentRepeat before, AppointmentRequest after) {
		if (before == AppointmentRepeat.NONE) {
			done.moveMarks(appointment.id, after.date());
			return;
		}
		for (LocalDate date : done.datesOf(appointment.id)) {
			if (!Occurrences.occursOn(after.date(), after.repeat(), date)) {
				done.unmark(appointment.id, date);
			}
		}
	}

	private static void checkDate(LocalDate date) {
		if (!PlausibleDates.accepts(date)) {
			throw ProblemException.invalid("date", "Data inválida.");
		}
	}

	private Appointment find(UUID id) {
		return appointments.findById(id).orElseThrow(() -> ProblemException.notFound(NOT_FOUND));
	}

	private static String blankToNull(String text) {
		return text == null || text.isBlank() ? null : text.trim();
	}

}
