package com.yelvo.plannu.agenda.internal.repositories;

import com.yelvo.plannu.agenda.internal.entities.AppointmentDone;
import com.yelvo.plannu.agenda.internal.entities.AppointmentDoneId;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AppointmentDoneRepository extends JpaRepository<AppointmentDone, AppointmentDoneId> {

	@Query("select d from AppointmentDone d where d.id.date between :from and :to")
	List<AppointmentDone> findBetween(@Param("from") LocalDate from, @Param("to") LocalDate to);

	@Query("select d.id.date from AppointmentDone d where d.id.appointmentId = :appointment")
	List<LocalDate> datesOf(@Param("appointment") UUID appointment);

	/** Idempotent: marking the same occurrence twice (a double click) is not an error. */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query(value = """
		insert into appointment_done (workspace_id, appointment_id, date)
		values (app_current_workspace(), :appointment, :date)
		on conflict do nothing
		""", nativeQuery = true)
	void mark(@Param("appointment") UUID appointment, @Param("date") LocalDate date);

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from AppointmentDone d where d.id.appointmentId = :appointment and d.id.date = :date")
	void unmark(@Param("appointment") UUID appointment, @Param("date") LocalDate date);

	/** A single appointment carries its done mark when it moves to another date. */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query(value = "update appointment_done set date = :date where appointment_id = :appointment", nativeQuery = true)
	void moveMarks(@Param("appointment") UUID appointment, @Param("date") LocalDate date);

}
