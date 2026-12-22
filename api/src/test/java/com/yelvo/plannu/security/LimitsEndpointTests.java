package com.yelvo.plannu.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.investments.internal.InvestmentsTestBase;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;

/**
 * The limits a server sets itself (plannu.attachments.* and plannu.limits.*), tried with small values: a workspace that
 * wants to store, register or follow more than its limit is told so, in Portuguese, and nothing is half done.
 */
@SpringBootTest(properties = {"plannu.attachments.workspace-quota-bytes=40", "plannu.limits.investments=2",
	"plannu.limits.investment-moves=3", "plannu.limits.workspace-moves=5", "plannu.limits.favorites=2"})
class LimitsEndpointTests extends InvestmentsTestBase {

	private static byte[] png() {
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		out.write(0x89);
		out.writeBytes("PNG".getBytes(StandardCharsets.ISO_8859_1));
		out.writeBytes(new byte[] {0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8});
		return out.toByteArray();
	}

	private static MockHttpServletRequestBuilder upload(String transaction, byte[] content, String name) {
		return post("/transactions/" + transaction + "/attachments").contentType(MediaType.APPLICATION_OCTET_STREAM)
			.header("X-File-Name", name).content(content);
	}

	// ---- F24, F22

	@Test
	void aWorkspaceCannotStoreMoreThanItsQuotaAndGetsItBackWhenAFileIsRemoved() throws Exception {
		ApiTestSupport api = user();
		ApiTestSupport other = user();
		String tx = tx(api, expense(account(api, "Itau"), "Mercado", 1000, "2026-12-10"));
		byte[] file = png();
		assertThat(file.length).isEqualTo(16);

		String first = api.read(api.perform(upload(tx, file, "a.png")).andExpect(status().isCreated()), "/id");
		api.perform(upload(tx, file, "b.png")).andExpect(status().isCreated());
		api.perform(upload(tx, file, "c.png")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.startsWith("Seus anexos passaram do limite de ")));

		// The quota is the workspace's: another person is not counted against it.
		String otherTx = tx(other, expense(account(other, "Nubank"), "Padaria", 500, "2026-12-10"));
		other.perform(upload(otherTx, file, "z.png")).andExpect(status().isCreated());

		api.perform(delete("/transactions/" + tx + "/attachments").param("ids", first)).andExpect(status().is2xxSuccessful());
		api.perform(upload(tx, file, "d.png")).andExpect(status().isCreated());
	}

	@Test
	void aDownloadIsSentFromTheStoreWithItsLengthAndItsContent() throws Exception {
		ApiTestSupport api = user();
		String tx = tx(api, expense(account(api, "Itau"), "Mercado", 1000, "2026-12-10"));
		byte[] file = png();
		String id = api.read(api.perform(upload(tx, file, "a.png")).andExpect(status().isCreated()), "/id");

		api.perform(get("/attachments/" + id)).andExpect(status().isOk()).andExpect(content().bytes(file))
			.andExpect(header().string("Content-Length", String.valueOf(file.length)));
		api.perform(get("/attachments/00000000-0000-7000-8000-000000000000")).andExpect(status().isNotFound());
	}

	// ---- F18 and the caps of an investment

	private static String number(int i) {
		return String.valueOf(i);
	}

	@Test
	void anInvestmentANewOneAndTheMovesOfAWorkspaceHaveALimitWithAMessage() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String first = invest(api, stock(broker, "LIMA1", buy("2026-01-10", 10_000, 1.0, here())));
		invest(api, stock(broker, "LIMB1", buy("2026-01-10", 10_000, 1.0, here())));
		api.call(HttpMethod.POST, "/investments", stock(broker, "LIMC1", buy("2026-01-10", 10_000, 1.0, here())))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("limite de 2 investimentos")));

		addMove(api, first, buy("2026-01-11", 10_000, 1.0, here()));
		addMove(api, first, buy("2026-01-12", 10_000, 1.0, here()));
		api.call(HttpMethod.POST, "/investments/" + first + "/moves", buy("2026-01-13", 10_000, 1.0, here())).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("até 3 movimentos")));
	}

	@Test
	void favoritesHaveALimitAndTheOnesAlreadyThereAreStillGivenBack() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/watchlist", Map.of("assetClass", "STOCK", "symbol", "FAVA1", "name", "A")).andExpect(status().isCreated());
		api.call(HttpMethod.POST, "/watchlist", Map.of("assetClass", "STOCK", "symbol", "FAVB1", "name", "B")).andExpect(status().isCreated());
		api.call(HttpMethod.POST, "/watchlist", Map.of("assetClass", "STOCK", "symbol", "FAVC1", "name", "C")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("limite de 2 favoritos")));
		api.call(HttpMethod.POST, "/watchlist", Map.of("assetClass", "STOCK", "symbol", "FAVA1", "name", "A")).andExpect(status().is2xxSuccessful());
	}

}
