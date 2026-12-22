package com.yelvo.plannu.billing.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.CancelReason;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import com.yelvo.plannu.billing.internal.PaymentBodies;
import com.yelvo.plannu.billing.internal.dto.CancelRequest;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/**
 * What the person says when canceling: optional, saved only when the cancellation went through, never in its way, and read by the
 * owner without a name.
 */
class CancellationFeedbackTests extends BillingTestBase {

	private static final String COUNT = "SELECT count(*) FROM cancellation_feedback WHERE workspace_id = :w::uuid";

	private ApiTestSupport subscribed() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
		return api;
	}

	private long savedOf(ApiTestSupport api) throws Exception {
		return ownerJdbc().sql(COUNT).param("w", api.workspaceId()).query(Long.class).single();
	}

	@Test
	void theReasonAndTheCommentReachThePanelWithoutTheName() throws Exception {
		ApiTestSupport api = subscribed();
		String words = "Senti falta de metas " + uid();

		api.call(HttpMethod.POST, "/billing/cancel", Map.of("reason", "MISSING_SOMETHING", "comment", "  " + words + "  ")).andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("CANCELED"));

		assertThat(savedOf(api)).isEqualTo(1);
		String panel = ApiTestSupport.admin(mvc, json).call(HttpMethod.GET, "/admin/subscriptions/cancellations").andExpect(status().isOk())
			.andExpect(jsonPath("$[0].comment").value(words)).andExpect(jsonPath("$[0].reason").value("MISSING_SOMETHING"))
			.andExpect(jsonPath("$[0].plan").value("MONTHLY")).andExpect(jsonPath("$[0].day").exists())
			.andReturn().getResponse().getContentAsString();
		assertThat(panel).doesNotContain(api.userId(), api.workspaceId(), "@");
	}

	@Test
	void sayingNothingCancelsAndSavesNothing() throws Exception {
		ApiTestSupport noBody = subscribed();
		noBody.call(HttpMethod.POST, "/billing/cancel").andExpect(status().isOk());
		ApiTestSupport blank = subscribed();
		blank.call(HttpMethod.POST, "/billing/cancel", Map.of("comment", "   ")).andExpect(status().isOk());

		assertThat(savedOf(noBody)).isZero();
		assertThat(savedOf(blank)).isZero();
	}

	@Test
	void aCommentThatIsTooLongIsRefusedBeforeAnythingIsCanceled() throws Exception {
		ApiTestSupport api = subscribed();

		api.call(HttpMethod.POST, "/billing/cancel", Map.of("comment", "a".repeat(501))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].message").value("O comentário tem no máximo 500 caracteres."));
		api.call(HttpMethod.POST, "/billing/cancel", Map.of("reason", "NOPE")).andExpect(status().isBadRequest());

		assertThat(asaas.alive()).containsExactly(subscriptionOf(api).asaasSubscriptionId());
	}

	@Test
	void nothingIsSavedWhenTheCancellationFails() throws Exception {
		ApiTestSupport api = subscribed();
		asaas.failure = new AsaasException(AsaasException.Kind.NETWORK, "down");

		api.call(HttpMethod.POST, "/billing/cancel", Map.of("reason", "OTHER")).andExpect(status().isServiceUnavailable());

		assertThat(savedOf(api)).isZero();
	}

	@Test
	void theCancellationStandsWhenTheFeedbackCannotBeSaved() throws Exception {
		ApiTestSupport api = subscribed();
		ownerJdbc().sql("REVOKE INSERT ON cancellation_feedback FROM plannu_app").update();
		try {
			api.call(HttpMethod.POST, "/billing/cancel", Map.of("reason", "OTHER")).andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("CANCELED"));
		}
		finally {
			ownerJdbc().sql("GRANT INSERT ON cancellation_feedback TO plannu_app").update();
		}
		assertThat(savedOf(api)).isZero();
	}

	@Test
	void theWordsOfThePersonStayOutOfTheLog() {
		assertThat(new CancelRequest(CancelReason.OTHER, "segredo")).hasToString("CancelRequest[OTHER]");
		assertThat(List.of(CancelRequest.EMPTY.saysSomething(), new CancelRequest(null, "x").saysSomething())).containsExactly(false, true);
	}

}
