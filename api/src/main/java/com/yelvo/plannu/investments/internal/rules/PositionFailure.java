package com.yelvo.plannu.investments.internal.rules;

/**
 * Thrown when a sell takes out what is not there.
 */
public class PositionFailure extends RuntimeException {

	public enum Reason {
		NOTHING_HELD, MORE_THAN_HELD
	}

	private final transient Reason reason;

	public PositionFailure(Reason reason) {
		super(reason.name());
		this.reason = reason;
	}

	public Reason reason() {
		return reason;
	}

}
