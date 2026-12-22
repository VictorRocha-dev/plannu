package com.yelvo.plannu.billing.internal;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.TestcontainersConfiguration;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import com.yelvo.plannu.billing.internal.repositories.SubscriptionRepository;
import com.yelvo.plannu.billing.internal.services.SubscriptionService;
import com.yelvo.plannu.identity.WorkspaceScope;
import java.util.UUID;
import java.util.function.UnaryOperator;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;

/**
 * Shared arrangement of the billing tests: every test is a new person (no subscription yet), Asaas is a fake, and the
 * subscription row can be changed directly the way the owner or a webhook would.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, FakeBillingConfig.class })
@TestPropertySource(properties = "plannu.billing.enabled=true")
public abstract class BillingTestBase {

	public static final String TOKEN = "webhook-test-token-0123456789-abcdefgh";
	public static final String CPF = "529.982.247-25";

	@Autowired
	protected MockMvc mvc;
	@Autowired
	protected ObjectMapper json;
	@Autowired
	protected FakePaymentGateway asaas;
	@Autowired
	protected SubscriptionRepository subscriptions;
	@Autowired
	protected SubscriptionService access;
	@Autowired
	private WorkspaceScope scope;
	@Autowired
	private PostgreSQLContainer postgres;
	@Autowired
	private PlatformTransactionManager txManager;

	@BeforeEach
	void resetAsaas() {
		asaas.reset();
	}

	/** A connection as the owner of the tables, to look at what the app role cannot read. */
	protected JdbcClient ownerJdbc() {
		return JdbcClient.create(new DriverManagerDataSource(postgres.getJdbcUrl(), "plannu_owner", "owner"));
	}

	protected ApiTestSupport user() {
		return new ApiTestSupport(mvc, json);
	}

	/** The subscription of the person, read the way the app does. */
	protected Subscription subscriptionOf(ApiTestSupport api) throws Exception {
		return inAccount(api, id -> subscriptions.findByUser(id).orElseThrow());
	}

	/** Changes the subscription row of the person directly (as the owner of the database would) and forgets the cache. */
	protected Subscription change(ApiTestSupport api, UnaryOperator<Subscription> change) throws Exception {
		Subscription saved = inAccount(api, id -> {
			Subscription next = change.apply(subscriptions.lockByUser(id).orElseThrow());
			subscriptions.save(next);
			return next;
		});
		access.invalidate(saved.userId());
		return saved;
	}

	private <T> T inAccount(ApiTestSupport api, java.util.function.Function<UUID, T> work) throws Exception {
		UUID workspace = UUID.fromString(api.workspaceId());
		UUID userId = UUID.fromString(api.userId());
		return scope.callIn(workspace, () -> new TransactionTemplate(txManager).execute(status -> work.apply(userId)));
	}

	protected ResultActions webhook(String token, String body) throws Exception {
		var request = post("/billing/webhook").contentType(MediaType.APPLICATION_JSON).content(body);
		if (token != null) {
			request.header("asaas-access-token", token);
		}
		return mvc.perform(request);
	}

	protected ResultActions event(String id, String type, String subscription, Long cents, String due) throws Exception {
		return webhook(TOKEN, eventBody(id, type, subscription, cents, due));
	}

	protected static String eventBody(String id, String type, String subscription, Long cents, String due) {
		String value = cents == null ? "" : ",\"value\":" + (cents / 100.0);
		String dueDate = due == null ? "" : ",\"dueDate\":\"" + due + "\"";
		return "{\"id\":\"" + id + "\",\"event\":\"" + type + "\",\"payment\":{\"id\":\"pay_x\",\"subscription\":\"" + subscription + "\""
			+ value + dueDate + ",\"creditCard\":{\"creditCardNumber\":\"4111\"},\"cpfCnpj\":\"52998224725\"}}";
	}

	protected static String uid() {
		return UUID.randomUUID().toString();
	}

}
