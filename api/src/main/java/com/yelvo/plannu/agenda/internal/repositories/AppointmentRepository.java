package com.yelvo.plannu.agenda.internal.repositories;

import com.yelvo.plannu.agenda.internal.dto.AppointmentRepeat;
import com.yelvo.plannu.agenda.internal.entities.Appointment;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AppointmentRepository extends JpaRepository<Appointment, UUID> {

	/** The series that can have an occurrence in the period: started by its end and, when single, not before its start. */
	@Query("""
		select a from Appointment a
		where a.date <= :to and (a.repeatKind <> :none or a.date >= :from)
		order by a.id
		""")
	List<Appointment> findThatMayOccur(@Param("from") LocalDate from, @Param("to") LocalDate to,
			@Param("none") AppointmentRepeat none);

}
