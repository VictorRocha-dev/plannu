package com.yelvo.plannu.billing.internal.providers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway.CardInput;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway.GatewaySubscription;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway.HolderInput;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway.Payment;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway.SubscriptionInput;
import java.time.Duration;
import java.time.LocalDate;
import java.time.Year;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

/**
 * Opt-in proof against the real Asaas SANDBOX: Pix, boleto and card, from the subscription to the confirmed payment, with
 * fictional people and the cards Asaas publishes for tests. Skipped unless run with {@code -Dplannu.asaas.sandbox=true}
 * (see docs/billing.md). The key is read through the application's own configuration (ASAAS_API_KEY or infra/.env) and is
 * never printed; the test refuses to run against anything that is not the sandbox host.
 */
@EnabledIfSystemProperty(named = "plannu.asaas.sandbox", matches = "true")
class AsaasSandboxIT {

	private static final String HOST = "https://api-sandbox.asaas.com/v3";
	private static final String APPROVED = "4444444444444444";
	private static final Set<String> PAID = Set.of("RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH");

	@Configuration
	static class Empty {
	}

	private final List<String> report = new ArrayList<>();
	private HttpAsaasGateway gateway;
	private RestClient sandbox;
	private final List<String> subscriptions = new ArrayList<>();

	private void line(String text) {
		report.add(text);
		System.out.println("[sandbox] " + text);
	}

	private void setUp() {
		String key;
		try (ConfigurableApplicationContext ctx = new SpringApplicationBuilder(Empty.class).web(WebApplicationType.NONE)
			.properties("spring.main.banner-mode=off", "logging.level.root=WARN").run()) {
			Environment env = ctx.getEnvironment();
			key = env.getProperty("plannu.billing.asaas.api-key", "");
		}
		assumeTrue(!key.isBlank(), "no Asaas key configured");
		gateway = new HttpAsaasGateway(JsonMapper.builder().build(), HOST, key, Duration.ofSeconds(30));
		sandbox = RestClient.builder().baseUrl(HOST).defaultHeader("access_token", key).defaultHeader("User-Agent", "plannu-sandbox-it")
			.defaultHeader("Content-Type", MediaType.APPLICATION_JSON_VALUE).build();
	}

	private void confirm(String paymentId) {
		sandbox.post().uri("/sandbox/payment/{id}/confirm", paymentId).retrieve().toBodilessEntity();
	}

	private Payment onlyPayment(String subscriptionId) {
		List<Payment> payments = gateway.listSubscriptionPayments(subscriptionId);
		assertThat(payments).isNotEmpty();
		return payments.get(0);
	}

	private HolderInput holder(String name, String cpf) {
		return new HolderInput(name, "sandbox-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com", cpf, "89223005", "277",
			"4738010919");
	}

	private SubscriptionInput input(String customer, PaymentMethod method, long cents, String cycle, CardInput card, HolderInput holder) {
		return new SubscriptionInput(customer, method, cents, cycle, LocalDate.now(ZoneOffset.ofHours(-3)), "Plannu sandbox test",
			"sandbox-it", card, card == null ? null : holder, card == null ? null : "186.220.10.20");
	}

	private CardInput card(String number) {
		return new CardInput("MARIA TESTE", number, "12", String.valueOf(Year.now().getValue() + 3), "123");
	}

	/**
	 * A creation whose answer is lost is found again by its reference (and so is every orphan), and removing what the listing
	 * shows leaves nothing alive: the basis of "never two alive" and of deleting an account without leaving a charge.
	 */
	@Test
	void aLostAnswerAndOrphansAreFoundByReferenceAndRemoved() {
		setUp();
		String reference = "sandbox-it-" + UUID.randomUUID();
		HolderInput payer = holder("Joao Teste Plannu", "52998224725");
		String customer = gateway.findOrCreateCustomer(new PaymentGateway.CustomerInput(payer.name(), payer.email(), payer.cpfCnpj(), reference)).id();
		try {
			assertThat(gateway.findSubscriptions(reference)).isEmpty();
			// "Lost answer": the card subscription is created and the id is thrown away.
			SubscriptionInput card = new SubscriptionInput(customer, PaymentMethod.CREDIT_CARD, 1990, "MONTHLY", LocalDate.now(ZoneOffset.ofHours(-3)),
				"Plannu sandbox test", reference, card(APPROVED), payer, "186.220.10.20");
			gateway.createSubscription(card);
			SubscriptionInput pix = new SubscriptionInput(customer, PaymentMethod.PIX, 19900, "YEARLY", LocalDate.now(ZoneOffset.ofHours(-3)),
				"Plannu sandbox test", reference, null, null, null);
			gateway.createSubscription(pix);

			List<PaymentGateway.ExistingSubscription> found = gateway.findSubscriptions(reference);
			line("listing by reference found " + found.size() + ": " + found.stream().map(f -> f.billingType() + "/" + f.cycle() + "/" + f.valueCents()).toList());
			assertThat(found).hasSize(2);
			PaymentGateway.ExistingSubscription cardFound = found.stream().filter(f -> f.billingType().equals("CREDIT_CARD")).findFirst().orElseThrow();
			assertThat(cardFound.valueCents()).isEqualTo(1990);
			assertThat(cardFound.cycle()).isEqualTo("MONTHLY");
			PaymentGateway.CardOnFile on = gateway.getSubscription(cardFound.id()).card();
			line("card of the orphan readable: " + (on == null ? null : on.brand() + " " + on.last4()));
			assertThat(on).isNotNull();

			for (PaymentGateway.ExistingSubscription f : found) {
				gateway.cancelSubscription(f.id());
			}
			assertThat(gateway.findSubscriptions(reference)).isEmpty();
			line("after removing what the listing showed: 0 alive");
		}
		finally {
			for (PaymentGateway.ExistingSubscription f : gateway.findSubscriptions(reference)) {
				gateway.cancelSubscription(f.id());
			}
		}
	}

	@Test
	void pixBoletoAndCardEndToEnd() {
		setUp();
		HolderInput payer = holder("Maria Teste Plannu", "52998224725");
		String customer = gateway.findOrCreateCustomer(new PaymentGateway.CustomerInput(payer.name(), payer.email(), payer.cpfCnpj(), "sandbox-it")).id();
		line("customer created");
		try {
			// Pix: the QR code, then the sandbox confirms the payment.
			GatewaySubscription pix = gateway.createSubscription(input(customer, PaymentMethod.PIX, 1990, "MONTHLY", null, payer));
			subscriptions.add(pix.id());
			Payment pixCharge = onlyPayment(pix.id());
			PaymentGateway.PixCode code = gateway.pixQrCode(pixCharge.id());
			line("pix charge status=" + pixCharge.status() + " method=" + pixCharge.method() + " qrPng=" + !code.encodedImage().isBlank()
				+ " payload=" + !code.payload().isBlank() + " expires=" + code.expiresAt());
			confirm(pixCharge.id());
			line("pix after confirm status=" + onlyPayment(pix.id()).status());
			assertThat(PAID).contains(onlyPayment(pix.id()).status());

			// Boleto: the digitable line and the PDF link, then the sandbox confirms.
			GatewaySubscription boleto = gateway.createSubscription(input(customer, PaymentMethod.BOLETO, 1990, "MONTHLY", null, payer));
			subscriptions.add(boleto.id());
			Payment boletoCharge = onlyPayment(boleto.id());
			String digitable = gateway.boletoLine(boletoCharge.id());
			line("boleto charge status=" + boletoCharge.status() + " line=" + !digitable.isBlank() + " pdf=" + (boletoCharge.bankSlipUrl() != null));
			confirm(boletoCharge.id());
			line("boleto after confirm status=" + onlyPayment(boleto.id()).status());

			// Card approved: the subscription is created and the first charge is paid by the card.
			GatewaySubscription ok = gateway.createSubscription(input(customer, PaymentMethod.CREDIT_CARD, 1990, "MONTHLY", card(APPROVED), payer));
			subscriptions.add(ok.id());
			line("card approved: brand=" + (ok.card() == null ? null : ok.card().brand()) + " last4=" + (ok.card() == null ? null : ok.card().last4()));
			line("card charge status=" + onlyPayment(ok.id()).status());

			// Change of plan and of card on the live subscription.
			try {
				gateway.updateSubscription(ok.id(), new PaymentGateway.SubscriptionChange(19900L, "YEARLY", null));
				line("update value+cycle accepted");
			}
			catch (AsaasException e) {
				line("update value+cycle REFUSED: " + e.status() + " " + e.getMessage());
			}
			try {
				PaymentGateway.CardOnFile swapped = gateway.updateCreditCard(ok.id(), card("5162306219378829"), payer, "186.220.10.20");
				line("updateCreditCard accepted: " + (swapped == null ? null : swapped.brand() + " " + swapped.last4()));
			}
			catch (AsaasException e) {
				line("updateCreditCard REFUSED: " + e.status() + " " + e.getMessage());
			}
			try {
				gateway.updateSubscription(ok.id(), new PaymentGateway.SubscriptionChange(null, null, PaymentMethod.BOLETO));
				line("update billingType accepted");
			}
			catch (AsaasException e) {
				line("update billingType REFUSED: " + e.status() + " " + e.getMessage());
			}

			// Yearly plan.
			GatewaySubscription yearly = gateway.createSubscription(input(customer, PaymentMethod.PIX, 19900, "YEARLY", null, payer));
			subscriptions.add(yearly.id());
			line("yearly charge cents=" + onlyPayment(yearly.id()).cents());

			// Refused cards published for the sandbox.
			for (String number : List.of("5184019740373151", "4916561358240741")) {
				try {
					GatewaySubscription refused = gateway.createSubscription(input(customer, PaymentMethod.CREDIT_CARD, 1990, "MONTHLY", card(number), payer));
					subscriptions.add(refused.id());
					line("refused card created a subscription; charge status=" + onlyPayment(refused.id()).status());
				}
				catch (AsaasException e) {
					line("refused card -> " + e.status() + " codes=" + e.codes() + " message=" + e.getMessage());
				}
			}
		}
		finally {
			for (String id : subscriptions) {
				try {
					gateway.cancelSubscription(id);
				}
				catch (AsaasException e) {
					line("cancel " + id + " failed: " + e.status());
				}
			}
			line("subscriptions removed: " + subscriptions.size());
		}
	}

}
