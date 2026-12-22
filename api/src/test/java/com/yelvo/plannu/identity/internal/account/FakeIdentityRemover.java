package com.yelvo.plannu.identity.internal.account;

import com.yelvo.plannu.identity.internal.providers.IdentityProviderException;
import com.yelvo.plannu.identity.internal.providers.IdentityRemover;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Stands in for Keycloak: remembers whom it was asked to remove, and can be switched off or made to fail.
 */
public class FakeIdentityRemover implements IdentityRemover {

	public final List<String> removed = new CopyOnWriteArrayList<>();
	/** False: the server has no admin credentials. */
	public volatile boolean configured = true;
	/** True: every call fails like an unreachable Keycloak. */
	public volatile boolean down;

	public void reset() {
		removed.clear();
		configured = true;
		down = false;
	}

	@Override
	public boolean configured() {
		return configured;
	}

	@Override
	public void remove(String subject) {
		if (down) {
			throw new IdentityProviderException("Keycloak did not answer");
		}
		removed.add(subject);
	}

}
