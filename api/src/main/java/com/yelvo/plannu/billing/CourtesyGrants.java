package com.yelvo.plannu.billing;

import java.util.List;
import java.util.UUID;

/**
 * The free access given by e-mail, for the admin module. Every change takes effect on the next request of the person.
 */
public interface CourtesyGrants {

	List<CourtesyGrant> list();

	/**
	 * Grants (or, for an e-mail that already has one, updates the remark and the end: idempotent).
	 *
	 * @throws org.springframework.web.ErrorResponseException 400 for an e-mail that is not one, 409 beyond 500 grants
	 */
	CourtesyGrant grant(String email, String note, java.time.LocalDate endsOn, String grantedBy);

	/** Removes the grant; false when there was none (revoking twice is fine). */
	boolean revoke(UUID id);

	/** Whether the e-mail is in the configuration list (plannu.billing.comp-emails). */
	boolean isConfigured(String email);

}
