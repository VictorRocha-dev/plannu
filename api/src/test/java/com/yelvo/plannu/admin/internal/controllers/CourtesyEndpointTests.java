package com.yelvo.plannu.admin.internal.controllers;

import com.yelvo.plannu.billing.internal.PaymentBodies;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import java.net.URI;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * Free access: the owner never pays, and the owner can give it to an e-mail address from the panel. Every change is effective
 * at once, matches only a verified and normalised e-mail, never touches what a person paid, and leaves one audit line.
 */
@ExtendWith(OutputCaptureExtension.class)
class CourtesyEndpointTests extends BillingTestBase {

	private static final LocalDate TODAY = LocalDate.now(ZoneOffset.ofHours(-3));

	@AfterEach
	void clean() {
		ownerJdbc().sql("DELETE FROM courtesy_grants").update();
		access.invalidateAll();
	}

	private ApiTestSupport admin() {
		return ApiTestSupport.admin(mvc, json);
	}

	private static String email() {
		return "friend" + UUID.randomUUID().toString().replace("-", "").substring(0, 10) + "@example.com";
	}

	private JsonNode grant(String email, String note, LocalDate endsOn) throws Exception {
		Map<String, Object> body = new java.util.HashMap<>();
		body.put("email", email);
		body.put("note", note);
		body.put("endsOn", endsOn == null ? null : endsOn.toString());
		return json.readTree(admin().call(HttpMethod.POST, "/admin/grants", body).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
	}

	private void revoke(JsonNode grantResponse) throws Exception {
		admin().call(HttpMethod.DELETE, "/admin/grants/" + grantResponse.at("/id").asString()).andExpect(status().isNoContent());
	}

	// ---- the owner

	@Test
	void theOwnerHasFullAccessWithoutASubscriptionAndTheScreensAreToldWhy() throws Exception {
		ApiTestSupport owner = admin();

		owner.call(HttpMethod.GET, "/billing").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("COMP"))
			.andExpect(jsonPath("$.access").value("FULL")).andExpect(jsonPath("$.courtesy").value("OWNER"))
			.andExpect(jsonPath("$.canCancel").value(false)).andExpect(jsonPath("$.awaitingPayment").value(false))
			.andExpect(jsonPath("$.nextCharge").doesNotExist());
		owner.call(HttpMethod.POST, "/accounts", Map.of("name", "Owner account")).andExpect(status().isCreated());
		owner.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isConflict());
		assertThat(asaas.calls).isEmpty();
	}

	@Test
	void theRoleInATokenOfAnotherClientDoesNotMakeAnOwner() throws Exception {
		ApiTestSupport mobile = ApiTestSupport.adminOfClient(mvc, json, "plannu-mobile");

		mobile.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("NONE")).andExpect(jsonPath("$.courtesy").doesNotExist());
		mobile.call(HttpMethod.POST, "/accounts", Map.of("name", "x")).andExpect(status().isPaymentRequired());
	}

	@Test
	void theUserListSaysWhereTheOwnersCourtesyComesFrom() throws Exception {
		ApiTestSupport owner = admin();
		owner.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.courtesy").value("OWNER"));
		String me = owner.read(owner.call(HttpMethod.GET, "/me"), "/email");

		JsonNode list = json.readTree(admin().perform(get(URI.create("/admin/users?search=" + me))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());

		assertThat(list.at("/items/0/courtesy").asString()).isEqualTo("OWNER");
	}

	// ---- grants

	@Test
	void aGrantMadeBeforeTheAccountExistsOpensTheFullAccessOnTheFirstSignIn() throws Exception {
		String address = email();
		JsonNode granted = grant("  " + address.toUpperCase() + " ", "a friend", null);
		assertThat(granted.at("/email").asString()).isEqualTo(address);
		assertThat(granted.at("/inUse").asBoolean()).isFalse();
		assertThat(granted.at("/payingToo").asBoolean()).isFalse();

		ApiTestSupport friend = new ApiTestSupport(mvc, json, address);

		friend.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("COMP")).andExpect(jsonPath("$.courtesy").value("GRANTED"))
			.andExpect(jsonPath("$.access").value("FULL")).andExpect(jsonPath("$.courtesyEndsOn").doesNotExist());
		friend.call(HttpMethod.POST, "/accounts", Map.of("name", "Free")).andExpect(status().isCreated());
		friend.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isConflict());
	}

	@Test
	void grantingAndRevokingTakeEffectAtOnceForAnAccountThatAlreadyExists() throws Exception {
		String address = email();
		ApiTestSupport friend = new ApiTestSupport(mvc, json, address);
		friend.call(HttpMethod.POST, "/accounts", Map.of("name", "Blocked")).andExpect(status().isPaymentRequired());

		JsonNode granted = grant(address, null, null);
		assertThat(granted.at("/inUse").asBoolean()).isTrue();
		friend.call(HttpMethod.POST, "/accounts", Map.of("name", "Now free")).andExpect(status().isCreated());

		revoke(granted);
		friend.call(HttpMethod.POST, "/accounts", Map.of("name", "Blocked again")).andExpect(status().isPaymentRequired());
		friend.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("NONE")).andExpect(jsonPath("$.courtesy").doesNotExist());
	}

	@Test
	void onlyAVerifiedAndExactEmailMatches() throws Exception {
		String local = "pal" + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
		grant(local + "@gmail.com", null, null);

		ApiTestSupport unverified = ApiTestSupport.unverified(mvc, json, local + "@gmail.com");
		unverified.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("NONE"));
		unverified.call(HttpMethod.POST, "/accounts", Map.of("name", "x")).andExpect(status().isPaymentRequired());
		// No Gmail dots merged, no plus tag stripped.
		new ApiTestSupport(mvc, json, local.substring(0, 3) + "." + local.substring(3) + "@gmail.com").call(HttpMethod.GET, "/billing")
			.andExpect(jsonPath("$.status").value("NONE"));
		new ApiTestSupport(mvc, json, local + "+tag@gmail.com").call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("NONE"));
		new ApiTestSupport(mvc, json, local.toUpperCase() + "@Gmail.com ").call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("COMP"));
	}

	@Test
	void anEndDateIsTheLastFreeDayAndAPastOneGivesNothing() throws Exception {
		String until = email();
		String over = email();
		grant(until, null, TODAY);
		JsonNode past = grant(over, null, TODAY.minusDays(1));
		assertThat(past.at("/active").asBoolean()).isFalse();

		new ApiTestSupport(mvc, json, until).call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("COMP"))
			.andExpect(jsonPath("$.courtesyEndsOn").value(TODAY.toString()));
		new ApiTestSupport(mvc, json, over).call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("NONE"));
	}

	@Test
	void whoPaysIsToldAndTheirSubscriptionSurvivesTheGrantAndItsRevocation() throws Exception {
		String address = email();
		ApiTestSupport payer = new ApiTestSupport(mvc, json, address);
		payer.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
		String subscription = subscriptionOf(payer).asaasSubscriptionId();
		event(uid(), "PAYMENT_CONFIRMED", subscription, 1990L, TODAY.toString()).andExpect(status().isOk());
		asaas.calls.clear();

		JsonNode granted = grant(address, "also pays", null);

		assertThat(granted.at("/payingToo").asBoolean()).isTrue();
		assertThat(granted.at("/paidStatus").asString()).isEqualTo("ACTIVE");
		payer.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("COMP"));
		assertThat(subscriptionOf(payer).status()).isEqualTo(SubscriptionStatus.ACTIVE);
		assertThat(asaas.calls).noneMatch(c -> c.startsWith("cancelSubscription"));

		revoke(granted);

		payer.call(HttpMethod.GET, "/billing").andExpect(jsonPath("$.status").value("ACTIVE")).andExpect(jsonPath("$.access").value("FULL"))
			.andExpect(jsonPath("$.periodEndsOn").exists());
		payer.call(HttpMethod.POST, "/accounts", Map.of("name", "Paid")).andExpect(status().isCreated());
	}

	@Test
	void listingShowsEveryFieldAndGrantingTwiceIsIdempotent() throws Exception {
		String address = email();
		JsonNode first = grant(address, "one", null);
		JsonNode again = grant(address, "two", TODAY.plusDays(30));
		assertThat(again.at("/id").asString()).isEqualTo(first.at("/id").asString());

		JsonNode list = json.readTree(admin().call(HttpMethod.GET, "/admin/grants").andExpect(status().isOk()).andReturn().getResponse().getContentAsString());

		assertThat(list).hasSize(1);
		JsonNode row = list.get(0);
		assertThat(row.at("/email").asString()).isEqualTo(address);
		assertThat(row.at("/note").asString()).isEqualTo("two");
		assertThat(row.at("/endsOn").asString()).isEqualTo(TODAY.plusDays(30).toString());
		assertThat(row.at("/createdBy").asString()).startsWith("user-");
		assertThat(row.at("/createdAt").asString()).isNotBlank();
		assertThat(row.at("/active").asBoolean()).isTrue();
		assertThat(row.at("/inUse").asBoolean()).isFalse();
		assertThat(row.at("/payingToo").asBoolean()).isFalse();
	}

	@Test
	void revokingTwiceOrSomethingThatNeverExistedIsFine() throws Exception {
		JsonNode granted = grant(email(), null, null);
		revoke(granted);
		revoke(granted);
		admin().call(HttpMethod.DELETE, "/admin/grants/" + UUID.randomUUID()).andExpect(status().isNoContent());
		admin().call(HttpMethod.DELETE, "/admin/grants/not-a-uuid").andExpect(status().isBadRequest());
	}

	@Test
	void theUserListSaysWhoseCourtesyIsGranted() throws Exception {
		String address = email();
		ApiTestSupport friend = new ApiTestSupport(mvc, json, address);
		friend.call(HttpMethod.GET, "/me").andExpect(status().isOk());
		grant(address, null, null);

		JsonNode list = json.readTree(admin().perform(get(URI.create("/admin/users?search=" + address))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());

		assertThat(list.at("/items/0/courtesy").asString()).isEqualTo("GRANTED");
		JsonNode none = json.readTree(admin().perform(get(URI.create("/admin/users?search=" + friendWithout()))).andReturn().getResponse().getContentAsString());
		assertThat(none.at("/items/0/courtesy").isNull() || none.at("/items/0/courtesy").isMissingNode()).isTrue();
	}

	private String friendWithout() throws Exception {
		String address = email();
		new ApiTestSupport(mvc, json, address).call(HttpMethod.GET, "/me").andExpect(status().isOk());
		return address;
	}

	@Test
	void theInputIsChecked() throws Exception {
		for (Object bad : new Object[] { "", "   ", "not-an-email", "a@b", "two words@x.com", "x".repeat(250) + "@example.com" }) {
			admin().call(HttpMethod.POST, "/admin/grants", Map.of("email", bad)).andExpect(status().isBadRequest());
		}
		admin().call(HttpMethod.POST, "/admin/grants", Map.of("note", "no email")).andExpect(status().isBadRequest());
		admin().call(HttpMethod.POST, "/admin/grants", Map.of("email", email(), "note", "r".repeat(201))).andExpect(status().isBadRequest());
	}

	@Test
	void thereIsALimitOfGrants() throws Exception {
		ownerJdbc().sql("INSERT INTO courtesy_grants (email, granted_by) SELECT 'bulk' || g || '@example.com', 'test' FROM generate_series(1, 500) g").update();

		admin().call(HttpMethod.POST, "/admin/grants", Map.of("email", email())).andExpect(status().isConflict());
		// An existing one can still be updated.
		admin().call(HttpMethod.POST, "/admin/grants", Map.of("email", "bulk1@example.com", "note", "still ok")).andExpect(status().isCreated());
	}

	@Test
	void theAppRoleCannotTouchTheTableDirectly() {
		org.assertj.core.api.Assertions.assertThatThrownBy(() -> appJdbc().sql("SELECT count(*) FROM courtesy_grants").query(Long.class).single())
			.hasMessageContaining("permission denied");
	}

	@org.springframework.beans.factory.annotation.Autowired
	private org.springframework.jdbc.core.simple.JdbcClient appJdbcClient;

	private org.springframework.jdbc.core.simple.JdbcClient appJdbc() {
		return appJdbcClient;
	}

	// ---- security, per endpoint

	@Test
	void everyCourtesyEndpointIsClosedToEveryoneButTheOwnerInAWebToken() throws Exception {
		String id = UUID.randomUUID().toString();
		Map<String, Object> body = Map.of("email", email());
		ApiTestSupport[] strangers = { user(), ApiTestSupport.adminOfClient(mvc, json, "plannu-mobile"),
			ApiTestSupport.adminOfClient(mvc, json, "plannu-mcp") };
		for (ApiTestSupport who : strangers) {
			who.call(HttpMethod.GET, "/admin/grants").andExpect(status().isForbidden());
			who.call(HttpMethod.POST, "/admin/grants", body).andExpect(status().isForbidden());
			who.call(HttpMethod.DELETE, "/admin/grants/" + id).andExpect(status().isForbidden());
		}
		mvc.perform(get("/admin/grants")).andExpect(status().isUnauthorized());
		mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/admin/grants")
			.contentType("application/json").content("{\"email\":\"a@b.co\"}")).andExpect(status().isUnauthorized());
		mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/admin/grants/" + id)).andExpect(status().isUnauthorized());
		// Nothing was written by any of them.
		assertThat(ownerJdbc().sql("SELECT count(*) FROM courtesy_grants").query(Long.class).single()).isZero();
	}

	// ---- audit

	@Test
	void eachChangeLeavesOneAuditLineWithoutTheWholeEmail(CapturedOutput output) throws Exception {
		String address = "audit" + UUID.randomUUID().toString().replace("-", "").substring(0, 8) + "@example.com";

		JsonNode granted = grant(address, "secret remark", null);
		revoke(granted);

		String log = output.getAll();
		assertThat(log).doesNotContain(address).doesNotContain("secret remark");
		assertThat(log).contains("granted courtesy to a***@example.com");
		assertThat(log.split("granted courtesy to", -1).length - 1).isEqualTo(1);
		assertThat(log).contains("revoked courtesy grant " + granted.at("/id").asString());
		assertThat(log.split("revoked courtesy grant", -1).length - 1).isEqualTo(1);
	}

}
