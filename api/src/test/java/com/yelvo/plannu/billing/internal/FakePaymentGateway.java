package com.yelvo.plannu.billing.internal;

import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Stands in for Asaas: remembers what it was asked and answers like a sandbox would. Nothing here reaches the network.
 * Every charge it makes has a Pix code or a boleto line to ask for; a card is approved, refused or analysed as the test says.
 */
public class FakePaymentGateway implements PaymentGateway {

	public final List<String> calls = new CopyOnWriteArrayList<>();
	public final List<CustomerInput> customersAsked = new CopyOnWriteArrayList<>();
	public final List<SubscriptionInput> subscriptionsAsked = new CopyOnWriteArrayList<>();
	public final List<String> cardUpdates = new CopyOnWriteArrayList<>();
	public final List<SubscriptionChange> changes = new CopyOnWriteArrayList<>();
	public final List<Payment> customerPayments = new ArrayList<>();
	public final Map<String, String> cycles = new HashMap<>();
	private final Map<String, SubscriptionInput> inputs = new ConcurrentHashMap<>();
	private final Map<String, String> statuses = new ConcurrentHashMap<>();
	private final Set<String> canceled = new HashSet<>();
	/** When set, every call fails with it. */
	public volatile AsaasException failure;
	/** When set, canceling answers that the subscription is already gone. */
	public volatile boolean cancelNotFound;
	/** When false the first charge of a new subscription is not there yet. */
	public volatile boolean invoiceReady = true;
	/** The Asaas status of the charge of every subscription that has no status of its own (PENDING until the test pays it). */
	public volatile String paymentStatus = "PENDING";
	/** What a card does when a subscription is created with it: APPROVED, REFUSED or ANALYSIS. */
	public volatile String cardResult = "APPROVED";
	/** What the refusal says, as Asaas would. */
	public volatile String refusal = "Transação não autorizada. Tente novamente com outro cartão.";
	/** When set, a creation reaches Asaas (the subscription exists) but its answer is lost: the call times out. */
	public volatile boolean loseAnswerOnCreate;
	/** When set, a creation waits here (after saying it entered) until the test lets it go: a slow card. */
	public volatile java.util.concurrent.CountDownLatch gate;
	public final java.util.concurrent.CountDownLatch entered = new java.util.concurrent.CountDownLatch(1);
	/** When set, the next listing by reference fails. */
	public volatile AsaasException listingFailure;
	/** When set, a subscription is created without the reference (as if the sender lost it). */
	private final Map<String, String> references = new ConcurrentHashMap<>();
	private final Map<String, CardOnFile> cardsOnFile = new ConcurrentHashMap<>();
	/** When set, the Pix code cannot be drawn. */
	public volatile boolean pixUnavailable;
	/** When set, the charges show this billing type (Asaas answers UNDEFINED before the payer chooses). */
	public volatile String methodShown;
	/** When set, the charges are due on this day. */
	public volatile LocalDate dueShown;
	/** When the Pix codes it draws stop working; a queue, so a second look can get a newer one (the last one stays). */
	public final java.util.Deque<Instant> pixExpiries = new java.util.concurrent.ConcurrentLinkedDeque<>();
	public final AtomicInteger pixCalls = new AtomicInteger();
	private final AtomicInteger sequence = new AtomicInteger();

	public void reset() {
		calls.clear();
		customersAsked.clear();
		subscriptionsAsked.clear();
		cardUpdates.clear();
		changes.clear();
		customerPayments.clear();
		cycles.clear();
		inputs.clear();
		statuses.clear();
		canceled.clear();
		failure = null;
		cancelNotFound = false;
		invoiceReady = true;
		paymentStatus = "PENDING";
		cardResult = "APPROVED";
		refusal = "Transação não autorizada. Tente novamente com outro cartão.";
		pixCalls.set(0);
		pixUnavailable = false;
		pixExpiries.clear();
		loseAnswerOnCreate = false;
		listingFailure = null;
		references.clear();
		gate = null;
		cardsOnFile.clear();
		methodShown = null;
		dueShown = null;
	}

	/** The subscriptions that were removed, in the order they were. */
	public Set<String> canceled() {
		return Set.copyOf(canceled);
	}

	/** The status the charge of a subscription is in. */
	public void setStatus(String subscriptionId, String status) {
		statuses.put(subscriptionId, status);
	}

	private void check(String call) {
		calls.add(call);
		if (failure != null) {
			throw failure;
		}
	}

	@Override
	public Customer findOrCreateCustomer(CustomerInput input) {
		check("findOrCreateCustomer");
		customersAsked.add(input);
		return new Customer("cus_" + sequence.incrementAndGet(), false);
	}

	@Override
	public GatewaySubscription createSubscription(SubscriptionInput input) {
		check("createSubscription");
		if (input.method() == PaymentMethod.CREDIT_CARD && "REFUSED".equals(cardResult)) {
			throw new AsaasException(AsaasException.Kind.HTTP, "Asaas answered 400 (POST /subscriptions): " + refusal, 400,
				List.of("invalid_creditCard"), null);
		}
		if (gate != null) {
			entered.countDown();
			try {
				gate.await();
			}
			catch (InterruptedException e) {
				Thread.currentThread().interrupt();
			}
		}
		subscriptionsAsked.add(input);
		String id = "sub_" + sequence.incrementAndGet();
		references.put(id, input.externalReference());
		cycles.put(id, input.cycle());
		inputs.put(id, input);
		CardOnFile on = null;
		if (input.method() == PaymentMethod.CREDIT_CARD) {
			String number = input.card().number();
			on = new CardOnFile("VISA", number.substring(number.length() - 4));
			cardsOnFile.put(id, on);
			statuses.put(id, "ANALYSIS".equals(cardResult) ? "AWAITING_RISK_ANALYSIS" : "CONFIRMED");
		}
		if (loseAnswerOnCreate) {
			throw new AsaasException(AsaasException.Kind.TIMEOUT, "slow");
		}
		return new GatewaySubscription(id, input.cycle(), "ACTIVE", false, on);
	}

	/** The subscriptions that exist at Asaas and were not removed. */
	public Set<String> alive() {
		Set<String> ids = new HashSet<>(cycles.keySet());
		ids.removeAll(canceled);
		return ids;
	}

	/** Makes a subscription exist at Asaas that nobody asked this fake for (created by another server, for example). */
	public String createBehindOurBack(String reference, PaymentMethod method, long cents, String cycle) {
		String id = "sub_" + sequence.incrementAndGet();
		references.put(id, reference);
		cycles.put(id, cycle);
		inputs.put(id, new SubscriptionInput("cus_x", method, cents, cycle, LocalDate.now(), "x", reference, null, null, null));
		return id;
	}

	@Override
	public List<ExistingSubscription> findSubscriptions(String externalReference) {
		check("findSubscriptions");
		// Only once something was created: the listing before a creation succeeds, the one after a lost answer fails.
		if (listingFailure != null && !subscriptionsAsked.isEmpty()) {
			throw listingFailure;
		}
		List<ExistingSubscription> found = new ArrayList<>();
		for (String id : alive()) {
			SubscriptionInput input = inputs.get(id);
			if (externalReference.equals(references.get(id)) && input != null) {
				found.add(new ExistingSubscription(id, input.cycle(), input.valueCents(), input.method().name()));
			}
		}
		return found;
	}

	@Override
	public GatewaySubscription updateSubscription(String id, SubscriptionChange change) {
		check("updateSubscription:" + id);
		changes.add(change);
		return new GatewaySubscription(id, cycles.getOrDefault(id, "MONTHLY"), "ACTIVE", false, null);
	}

	@Override
	public CardOnFile updateCreditCard(String id, CardInput card, HolderInput holder, String remoteIp) {
		check("updateCreditCard:" + id);
		cardUpdates.add(id + "|" + remoteIp);
		return new CardOnFile("MASTERCARD", card.number().substring(card.number().length() - 4));
	}

	@Override
	public PixCode pixQrCode(String paymentId) {
		check("pixQrCode:" + paymentId);
		if (pixUnavailable) {
			throw new AsaasException(AsaasException.Kind.HTTP, "Asaas answered 404", 404, List.of(), null);
		}
		pixCalls.incrementAndGet();
		Instant expires = pixExpiries.size() > 1 ? pixExpiries.poll() : pixExpiries.peek();
		return new PixCode("iVBORw0KGgoFAKEPNG" + paymentId, "00020126FAKEPIX" + paymentId,
			expires == null ? Instant.now().plus(java.time.Duration.ofDays(365)) : expires);
	}

	@Override
	public String boletoLine(String paymentId) {
		check("boletoLine:" + paymentId);
		return "23793.38128 60000.000003 00000.000400 1 84340000019900";
	}

	@Override
	public GatewaySubscription getSubscription(String id) {
		check("getSubscription");
		if (!cycles.containsKey(id)) {
			throw new AsaasException(AsaasException.Kind.HTTP, "Asaas answered 404", 404, List.of(), null);
		}
		return new GatewaySubscription(id, cycles.get(id), "ACTIVE", false, cardsOnFile.get(id));
	}

	@Override
	public void cancelSubscription(String id) {
		check("cancelSubscription:" + id);
		if (cancelNotFound) {
			throw new AsaasException(AsaasException.Kind.HTTP, "Asaas answered 404", 404, List.of(), null);
		}
		canceled.add(id);
	}

	@Override
	public List<Payment> listSubscriptionPayments(String subscriptionId) {
		check("listSubscriptionPayments");
		if (!invoiceReady || canceled.contains(subscriptionId)) {
			return List.of();
		}
		SubscriptionInput input = inputs.get(subscriptionId);
		String method = methodShown != null ? methodShown : input == null ? "PIX" : input.method().name();
		LocalDate due = dueShown != null ? dueShown : input == null ? LocalDate.parse("2026-12-22") : input.nextDueDate();
		long cents = input == null ? 1990 : input.valueCents();
		String status = statuses.getOrDefault(subscriptionId, paymentStatus);
		return List.of(new Payment("pay_" + subscriptionId, due, null, cents, status, method, null,
			"https://sandbox.asaas.com/i/" + subscriptionId, null, false, "https://sandbox.asaas.com/b/pdf/" + subscriptionId));
	}

	@Override
	public List<Payment> listCustomerPayments(String customerId, int limit) {
		check("listCustomerPayments");
		return List.copyOf(customerPayments);
	}

}
