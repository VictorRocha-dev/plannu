package com.yelvo.plannu.billing.internal;

import com.yelvo.plannu.billing.internal.providers.AsaasException;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Stands in for Asaas: remembers what it was asked and answers like a sandbox would. Nothing here reaches the network.
 */
public class FakePaymentGateway implements PaymentGateway {

	public final List<String> calls = new CopyOnWriteArrayList<>();
	public final List<CustomerInput> customersAsked = new CopyOnWriteArrayList<>();
	public final List<SubscriptionInput> subscriptionsAsked = new CopyOnWriteArrayList<>();
	public final List<Payment> customerPayments = new ArrayList<>();
	public final Map<String, String> cycles = new HashMap<>();
	/** When set, every call fails with it. */
	public volatile AsaasException failure;
	/** When set, canceling answers that the subscription is already gone. */
	public volatile boolean cancelNotFound;
	/** When false the first charge of a new subscription is not there yet. */
	public volatile boolean invoiceReady = true;
	/** When set, a subscription that asks for a return link is refused with 400, as Asaas does for a domain it does not know. */
	public volatile boolean refuseReturnLink;
	/** The Asaas status of the charge of every subscription (PENDING until the test pays it). */
	public volatile String paymentStatus = "PENDING";
	private final AtomicInteger sequence = new AtomicInteger();

	public void reset() {
		calls.clear();
		customersAsked.clear();
		subscriptionsAsked.clear();
		customerPayments.clear();
		cycles.clear();
		failure = null;
		cancelNotFound = false;
		invoiceReady = true;
		refuseReturnLink = false;
		paymentStatus = "PENDING";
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
		if (refuseReturnLink && input.successUrl() != null) {
			throw new AsaasException(AsaasException.Kind.HTTP, "Asaas answered 400", 400, List.of("invalid callback"), null);
		}
		subscriptionsAsked.add(input);
		String id = "sub_" + sequence.incrementAndGet();
		cycles.put(id, input.cycle());
		return new GatewaySubscription(id, input.cycle(), "ACTIVE", false);
	}

	@Override
	public GatewaySubscription getSubscription(String id) {
		check("getSubscription");
		if (!cycles.containsKey(id)) {
			throw new AsaasException(AsaasException.Kind.HTTP, "Asaas answered 404", 404, List.of(), null);
		}
		return new GatewaySubscription(id, cycles.get(id), "ACTIVE", false);
	}

	@Override
	public void cancelSubscription(String id) {
		check("cancelSubscription:" + id);
		if (cancelNotFound) {
			throw new AsaasException(AsaasException.Kind.HTTP, "Asaas answered 404", 404, List.of(), null);
		}
	}

	@Override
	public List<Payment> listSubscriptionPayments(String subscriptionId) {
		check("listSubscriptionPayments");
		if (!invoiceReady) {
			return List.of();
		}
		return List.of(new Payment("pay_" + subscriptionId, LocalDate.parse("2026-12-22"), null, 1990, paymentStatus, "UNDEFINED", null,
			"https://sandbox.asaas.com/i/" + subscriptionId, null, false));
	}

	@Override
	public List<Payment> listCustomerPayments(String customerId, int limit) {
		check("listCustomerPayments");
		return List.copyOf(customerPayments);
	}

}
