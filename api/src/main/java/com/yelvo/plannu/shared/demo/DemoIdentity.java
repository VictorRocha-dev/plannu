package com.yelvo.plannu.shared.demo;

/**
 * Who the demo is. The subject, the e-mail and the name are fixed here, never read from the token: the demo identity is
 * known by the client that asked for its token (see {@link DemoCaller}), and it can never be mistaken for a person.
 */
public final class DemoIdentity {

	/** What the user is stored under; Keycloak subjects are UUIDs, so no person can have it. */
	public static final String SUBJECT = "plannu-demo-visitor";

	/** A reserved address (the invalid top level domain), so it cannot belong to anyone. */
	public static final String EMAIL = "demo@plannu.invalid";

	/** The fictional person of the example account. */
	public static final String NAME = "Marina Teixeira";

	private DemoIdentity() {
	}

}
