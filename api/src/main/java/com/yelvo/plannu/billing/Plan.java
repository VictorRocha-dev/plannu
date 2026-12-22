package com.yelvo.plannu.billing;

/**
 * The plans an account can hold. Only MONTHLY is offered today; YEARLY stays so the column can hold it (and an old yearly
 * subscription keeps working), but it has no price unless one is configured and subscribing to it is refused.
 * What each plan costs is configuration (see {@link PlanPrices}), not code.
 */
@io.swagger.v3.oas.annotations.media.Schema(name = "BillingPlan")
public enum Plan {

	MONTHLY("Mensal", 1),
	YEARLY("Anual", 12);

	/** Free trial from the moment the account is created, no card needed (the same 7 days as V7__billing_and_admin.sql). */
	public static final int TRIAL_DAYS = 7;

	/** After a charge goes overdue, or a paid period ends, the app stays fully usable for this many days. */
	public static final int GRACE_DAYS = 3;

	private final String label;
	private final int months;

	Plan(String label, int months) {
		this.label = label;
		this.months = months;
	}

	public String label() {
		return label;
	}

	/** Months one payment covers. */
	public int months() {
		return months;
	}

}
