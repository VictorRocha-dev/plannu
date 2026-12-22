package com.yelvo.plannu.billing.internal.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.TestcontainersConfiguration;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import com.yelvo.plannu.billing.internal.FakeBillingConfig;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;

/**
 * The webhook is recognised by its decoded path, on a real server (MockMvc does not decode the way Tomcat does): an encoded
 * spelling of the route gets the same token check and the same body limit, and a chunked body is capped by what is read.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import({ TestcontainersConfiguration.class, FakeBillingConfig.class })
@TestPropertySource(properties = "plannu.billing.enabled=true")
class WebhookRawPathTests {

	private static final byte[] BIG = new byte[100 * 1024];

	static {
		Arrays.fill(BIG, (byte) 'a');
	}

	@LocalServerPort
	private int port;

	private HttpResponse<String> post(String path, String token, HttpRequest.BodyPublisher body) throws Exception {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
			.header("Content-Type", "application/json").POST(body);
		if (token != null) {
			request.header("asaas-access-token", token);
		}
		return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString());
	}

	@Test
	void anEncodedSpellingOfTheRouteGetsTheSameBodyLimit() throws Exception {
		assertThat(post("/billing/webhook", BillingTestBase.TOKEN, HttpRequest.BodyPublishers.ofByteArray(BIG)).statusCode()).isEqualTo(413);
		assertThat(post("/billing/%77ebhook", BillingTestBase.TOKEN, HttpRequest.BodyPublishers.ofByteArray(BIG)).statusCode()).isEqualTo(413);
		assertThat(post("/billing/%77%65bhook", BillingTestBase.TOKEN, HttpRequest.BodyPublishers.ofByteArray(BIG)).statusCode()).isEqualTo(413);
	}

	@Test
	void theTokenIsCheckedBeforeTheBodyIsRead() throws Exception {
		assertThat(post("/billing/%77ebhook", "wrong", HttpRequest.BodyPublishers.ofByteArray(BIG)).statusCode()).isEqualTo(401);
		assertThat(post("/billing/%77ebhook", null, HttpRequest.BodyPublishers.ofByteArray(BIG)).statusCode()).isEqualTo(401);
	}

	@Test
	void aChunkedBodyIsCappedByTheBytesActuallyRead() throws Exception {
		HttpRequest.BodyPublisher chunked = HttpRequest.BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(BIG));

		assertThat(post("/billing/%77ebhook", BillingTestBase.TOKEN, chunked).statusCode()).isEqualTo(413);
	}

	@Test
	void aSmallEventStillReachesTheControllerThroughEitherSpelling() throws Exception {
		String event = "{\"id\":\"evt_raw_1\",\"event\":\"PAYMENT_CREATED\",\"payment\":{\"subscription\":\"sub_none\"}}";

		HttpResponse<String> plain = post("/billing/webhook", BillingTestBase.TOKEN, HttpRequest.BodyPublishers.ofString(event));
		HttpResponse<String> encoded = post("/billing/%77ebhook", BillingTestBase.TOKEN, HttpRequest.BodyPublishers.ofString(
			event.replace("evt_raw_1", "evt_raw_2")));

		assertThat(plain.statusCode()).isEqualTo(200);
		assertThat(encoded.statusCode()).isEqualTo(200);
		assertThat(encoded.body()).contains("IGNORED");
	}

}
