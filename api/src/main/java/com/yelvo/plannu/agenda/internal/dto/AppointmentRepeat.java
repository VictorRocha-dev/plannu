package com.yelvo.plannu.agenda.internal.dto;

/**
 * How often an appointment happens again: monthly and yearly ones keep the day, clamped to the month.
 */
public enum AppointmentRepeat {
	NONE, WEEKLY, MONTHLY, YEARLY
}
