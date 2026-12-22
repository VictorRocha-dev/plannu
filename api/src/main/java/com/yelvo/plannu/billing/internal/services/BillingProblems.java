package com.yelvo.plannu.billing.internal.services;

import com.yelvo.plannu.billing.internal.providers.AsaasException;
import com.yelvo.plannu.shared.web.ProblemException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The texts the person reads when billing cannot do what was asked (the same ones the web app showed).
 */
final class BillingProblems {

	private static final Logger log = LoggerFactory.getLogger(BillingProblems.class);

	static final String DISABLED = "A cobrança está desativada neste servidor.";
	static final String UNAVAILABLE = "Pagamentos indisponíveis no momento.";
	static final String ASAAS_DOWN = "Não foi possível falar com o Asaas agora. Tente de novo em instantes.";

	private BillingProblems() {
	}

	/** What an Asaas failure means for the person. Logs the kind, status and codes only; the message is already masked. */
	static ProblemException of(AsaasException e) {
		log.error("Billing: {} {} {} {}", e.kind(), e.status(), e.codes(), e.getMessage());
		return ProblemException.unavailable(e.kind() == AsaasException.Kind.CONFIG ? UNAVAILABLE : ASAAS_DOWN);
	}

}
