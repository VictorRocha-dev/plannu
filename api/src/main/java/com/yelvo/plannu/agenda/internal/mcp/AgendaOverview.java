package com.yelvo.plannu.agenda.internal.mcp;

import com.yelvo.plannu.agenda.internal.dto.OccurrenceResponse;
import com.yelvo.plannu.agenda.internal.services.AppointmentService;
import com.yelvo.plannu.mcp.OverviewSection;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/** The appointments of the next seven days in plannu_overview. */
@Component
class AgendaOverview implements OverviewSection {

	private static final int SHOWN = 5;

	private final AppointmentService appointments;
	private final Clock clock;

	AgendaOverview(AppointmentService appointments, Clock clock) {
		this.appointments = appointments;
		this.clock = clock;
	}

	@Override
	public String name() {
		return "agenda";
	}

	@Override
	public Object read() {
		LocalDate today = LocalDate.now(clock);
		List<OccurrenceResponse> next = appointments.list(today, today.plusDays(7)).stream().filter(o -> !o.done()).toList();
		return Map.of("next7DaysCount", next.size(), "next", next.stream().limit(SHOWN).toList());
	}

}
