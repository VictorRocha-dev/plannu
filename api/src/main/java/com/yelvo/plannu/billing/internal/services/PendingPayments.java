package com.yelvo.plannu.billing.internal.services;

import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.PlanPrices;
import com.yelvo.plannu.billing.internal.dto.PendingPaymentResponse;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway.Payment;
import com.yelvo.plannu.billing.internal.rules.BillingDates;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Turns the open charge of Asaas into what the payment screen shows: the Pix code or the boleto line, kept for a few minutes
 * per charge so reloading the page (or polling it) shows the same one without asking Asaas again, and never creating another.
 */
@Service
class PendingPayments {

	static final Set<String> OPEN = Set.of("PENDING", "OVERDUE", "AWAITING_RISK_ANALYSIS");
	private static final Logger log = LoggerFactory.getLogger(PendingPayments.class);
	private static final Duration KEEP = Duration.ofMinutes(10);
	/** How long to wait before asking again for a code that Asaas gave already expired: the screen polls every few seconds. */
	private static final Duration STALE_PAUSE = Duration.ofSeconds(15);
	private static final int MAX = 5_000;

	private record Details(PendingPaymentResponse.Pix pix, PendingPaymentResponse.Boleto boleto, Instant at) {
	}

	private final PaymentGateway gateway;
	private final PlanPrices prices;
	private final Clock clock = Clock.system(BillingDates.BRASILIA);
	private final ConcurrentHashMap<String, Details> details = new ConcurrentHashMap<>();

	PendingPayments(PaymentGateway gateway, PlanPrices prices) {
		this.gateway = gateway;
		this.prices = prices;
	}

	/** The open charge the person has to deal with, among the charges of the subscription; the earliest due date first. */
	static Optional<Payment> openOf(java.util.List<Payment> payments) {
		return payments.stream().filter(p -> !p.deleted() && OPEN.contains(p.status()))
			.min(java.util.Comparator.comparing(Payment::dueDate, java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder())));
	}

	/**
	 * What to show for the charge; empty when there is nothing to do about it (a card charge that is simply scheduled).
	 */
	Optional<PendingPaymentResponse> view(Subscription row, Payment payment) {
		PaymentMethod method = methodOf(payment, row);
		if (method == null) {
			return Optional.empty();
		}
		LocalDate today = LocalDate.now(clock);
		boolean due = payment.dueDate() == null || !payment.dueDate().isAfter(today);
		PendingPaymentResponse.Status status;
		if ("AWAITING_RISK_ANALYSIS".equals(payment.status()) || method == PaymentMethod.CREDIT_CARD && due && !"OVERDUE".equals(payment.status())) {
			status = PendingPaymentResponse.Status.IN_ANALYSIS;
		}
		else if ("OVERDUE".equals(payment.status())) {
			status = PendingPaymentResponse.Status.OVERDUE;
		}
		else if (method == PaymentMethod.CREDIT_CARD) {
			// The next renewal of a card: Asaas charges it by itself, nothing to show.
			return Optional.empty();
		}
		else {
			status = PendingPaymentResponse.Status.WAITING;
		}
		Plan plan = prices.ofCharge(payment.cents()).orElse(row.plan());
		Details extra = method == PaymentMethod.CREDIT_CARD ? new Details(null, null, clock.instant()) : detailsOf(payment, method);
		return Optional.of(new PendingPaymentResponse(payment.id(), method, plan, payment.cents(), payment.dueDate(), status,
			extra.pix(), extra.boleto()));
	}

	/** A code that expired since it was read is asked for again at once: Asaas may have a new one for the same charge. */
	private static Duration keepFor(Details hit, Instant now) {
		if (!expired(hit.pix(), now)) {
			return KEEP;
		}
		return expired(hit.pix(), hit.at()) ? STALE_PAUSE : Duration.ZERO;
	}

	/** The code stopped working at the time Asaas gave for it (a code with no time never does). */
	static boolean expired(PendingPaymentResponse.Pix pix, Instant now) {
		return pix != null && pix.expiresAt() != null && !now.isBefore(pix.expiresAt());
	}

	private static PaymentMethod methodOf(Payment payment, Subscription row) {
		try {
			return PaymentMethod.valueOf(payment.method());
		}
		catch (IllegalArgumentException e) {
			return row.paymentMethod();
		}
	}

	private Details detailsOf(Payment payment, PaymentMethod method) {
		Instant now = clock.instant();
		Details hit = details.get(payment.id());
		if (hit != null && now.isBefore(hit.at().plus(keepFor(hit, now)))) {
			return hit;
		}
		PendingPaymentResponse.Pix pix = null;
		PendingPaymentResponse.Boleto boleto = null;
		try {
			if (method == PaymentMethod.PIX) {
				PaymentGateway.PixCode code = gateway.pixQrCode(payment.id());
				pix = new PendingPaymentResponse.Pix(code.encodedImage(), code.payload(), code.expiresAt());
			}
			else {
				boleto = new PendingPaymentResponse.Boleto(gateway.boletoLine(payment.id()), payment.bankSlipUrl());
			}
		}
		catch (AsaasException e) {
			// The charge is shown without its code; the next look asks again.
			log.warn("Billing: could not read the {} of a charge ({} {})", method, e.kind(), e.status());
			return new Details(null, null, now.minus(KEEP));
		}
		if (details.size() >= MAX) {
			details.clear();
		}
		Details made = new Details(pix, boleto, now);
		details.put(payment.id(), made);
		return made;
	}

}
