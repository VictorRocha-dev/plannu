package com.yelvo.plannu.billing.internal.services;

import com.yelvo.plannu.billing.CourtesyGrant;
import com.yelvo.plannu.billing.CourtesyGrants;
import com.yelvo.plannu.billing.internal.config.BillingProperties;
import com.yelvo.plannu.billing.internal.repositories.CourtesyRepository;
import com.yelvo.plannu.billing.internal.rules.Emails;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;

/**
 * Free access by e-mail. A change clears the access cache at once, so the person's next request already sees it. Granting to
 * someone who pays does not touch their subscription: the answer says so, and revoking gives back exactly what they paid for.
 */
@Service
class CourtesyGrantService implements CourtesyGrants {

	private final CourtesyRepository grants;
	private final SubscriptionService subscriptions;
	private final BillingProperties properties;

	CourtesyGrantService(CourtesyRepository grants, SubscriptionService subscriptions, BillingProperties properties) {
		this.grants = grants;
		this.subscriptions = subscriptions;
		this.properties = properties;
	}

	@Override
	public List<CourtesyGrant> list() {
		return grants.list();
	}

	@Override
	public CourtesyGrant grant(String email, String note, LocalDate endsOn, String grantedBy) {
		String normalized = Emails.normalize(email);
		if (!Emails.isValid(normalized)) {
			throw ProblemException.invalid("email", "Informe um e-mail válido.");
		}
		if (note != null && note.length() > 200) {
			throw ProblemException.invalid("note", "A observação tem no máximo 200 caracteres.");
		}
		UUID id;
		try {
			id = grants.grant(normalized, note == null || note.isBlank() ? null : note.strip(), endsOn, grantedBy);
		}
		catch (DataAccessException e) {
			if (String.valueOf(e.getMessage()).contains("courtesy_limit")) {
				throw ProblemException.conflict("O limite de 500 acessos liberados foi atingido. Remova algum antes.");
			}
			throw e;
		}
		subscriptions.invalidateAll();
		return grants.list().stream().filter(g -> g.id().equals(id)).findFirst().orElseThrow();
	}

	@Override
	public boolean revoke(UUID id) {
		boolean removed = grants.revoke(id);
		subscriptions.invalidateAll();
		return removed;
	}

	@Override
	public boolean isConfigured(String email) {
		return properties.isCourtesy(email);
	}

}
