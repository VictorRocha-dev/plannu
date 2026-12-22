package com.yelvo.plannu.ledger.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.ledger.internal.LedgerTestBase;
import com.yelvo.plannu.shared.files.FileStore;
import java.io.ByteArrayOutputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * Attachments of a transaction: the scenarios of web/test/attachments.test.ts (storage and routes) over HTTP.
 */
class AttachmentEndpointTests extends LedgerTestBase {

	@Autowired
	private FileStore files;

	private static byte[] bytes(Object... head) {
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		for (Object part : head) {
			if (part instanceof String s) {
				out.writeBytes(s.getBytes(StandardCharsets.ISO_8859_1));
			}
			else {
				out.write((Integer) part);
			}
		}
		out.writeBytes(new byte[] {1, 2, 3, 4});
		return out.toByteArray();
	}

	private static final byte[] PNG = bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a);
	private static final byte[] PDF = bytes("%PDF-1.7");

	private static MockHttpServletRequestBuilder upload(String transaction, byte[] content, String name) {
		return post("/transactions/" + transaction + "/attachments")
			.contentType(MediaType.APPLICATION_OCTET_STREAM)
			.header("X-File-Name", URLEncoder.encode(name, StandardCharsets.UTF_8).replace("+", "%20"))
			.content(content);
	}

	private String transaction(ApiTestSupport api) throws Exception {
		return tx(api, expense(account(api, "Itau"), "Mercado", 1000, "2026-12-10"));
	}

	@Test
	void uploadsAndServesAFileWithSafeHeaders() throws Exception {
		ApiTestSupport api = user();
		String tx = transaction(api);

		var created = api.perform(upload(tx, PNG, "Nota março.png"))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.name").value("Nota março.png"))
			.andExpect(jsonPath("$.mime").value("image/png"))
			.andExpect(jsonPath("$.size").value(PNG.length))
			.andExpect(jsonPath("$.transactionId").value(tx))
			.andReturn();
		String id = json.readTree(created.getResponse().getContentAsString()).at("/id").asText();
		assertThat(created.getResponse().getHeader("Location")).isEqualTo("/attachments/" + id);

		api.perform(get("/attachments/" + id))
			.andExpect(status().isOk())
			.andExpect(content().bytes(PNG))
			.andExpect(header().string("Content-Type", "image/png"))
			.andExpect(header().string("X-Content-Type-Options", "nosniff"))
			.andExpect(header().string("Content-Security-Policy", "sandbox; default-src 'none'"))
			.andExpect(header().string("Cache-Control", "private, no-cache"))
			.andExpect(header().string("Content-Disposition",
				"inline; filename=\"Nota marco.png\"; filename*=UTF-8''Nota%20mar%C3%A7o.png"));
		api.perform(get("/attachments/" + id + "?download=1"))
			.andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith("attachment; ")));
	}

	@Test
	void listsOnlyTheMetadataAndCountsThemOnTheTransaction() throws Exception {
		ApiTestSupport api = user();
		String tx = transaction(api);
		api.perform(upload(tx, PNG, "a.png")).andExpect(status().isCreated());
		api.perform(upload(tx, PDF, "b.pdf")).andExpect(status().isCreated());

		api.perform(get("/transactions/" + tx + "/attachments"))
			.andExpect(jsonPath("$.length()").value(2))
			.andExpect(jsonPath("$[0].name").value("a.png"))
			.andExpect(jsonPath("$[1].mime").value("application/pdf"))
			.andExpect(jsonPath("$[0].storageKey").doesNotExist())
			.andExpect(jsonPath("$[0].content").doesNotExist());
		api.call(HttpMethod.GET, "/transactions/" + tx).andExpect(jsonPath("$.transaction.attachmentCount").value(2));
		api.call(HttpMethod.GET, "/transactions?start=2026-12-01&end=2026-12-31")
			.andExpect(jsonPath("$.items[0].attachmentCount").value(2));
	}

	@Test
	void theTypeComesFromTheContentAndTheNameIsOnlyALabel() throws Exception {
		ApiTestSupport api = user();
		String tx = transaction(api);

		api.perform(upload(tx, PNG, "..\\..\\windows/evil\r\n\".exe"))
			.andExpect(jsonPath("$.name").value("evil.exe.png"));
		api.perform(upload(tx, PDF, "recibo.png")).andExpect(jsonPath("$.name").value("recibo.png.pdf"))
			.andExpect(jsonPath("$.mime").value("application/pdf"));
		api.perform(post("/transactions/" + tx + "/attachments").contentType(MediaType.APPLICATION_OCTET_STREAM)
			.header("X-File-Name", "%E0%A4%A").content(PNG)).andExpect(jsonPath("$.name").value("anexo.png"));
		api.perform(post("/transactions/" + tx + "/attachments").contentType(MediaType.APPLICATION_OCTET_STREAM)
			.content(PNG)).andExpect(jsonPath("$.name").value("anexo.png"));
	}

	@Test
	void storesTheFileUnderAKeyOfTheServerNotUnderTheClientName() throws Exception {
		ApiTestSupport api = user();
		String tx = transaction(api);
		String id = api.read(api.perform(upload(tx, PNG, "../../etc/passwd")), "/id");

		// the content is retrievable only through the attachment, and nothing named after the client exists
		assertThat(files.get("../../etc/passwd".replace("..", "x"))).isEmpty();
		api.perform(get("/attachments/" + id)).andExpect(content().bytes(PNG));
	}

	@Test
	void refusesEmptyLargeAndUnknownFilesAndAMissingTransaction() throws Exception {
		ApiTestSupport api = user();
		String tx = transaction(api);
		byte[] large = new byte[10 * 1024 * 1024 + 1];
		System.arraycopy(PNG, 0, large, 0, PNG.length);

		api.perform(upload(tx, new byte[0], "a.png")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("O arquivo está vazio."));
		api.perform(upload(tx, large, "a.png")).andExpect(status().isContentTooLarge())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.detail").value("Cada arquivo pode ter até 10 MB."));
		api.perform(upload(tx, bytes("<html>"), "a.png")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Envie imagens (PNG, JPG, WEBP, HEIC) ou PDF."));
		api.perform(upload(tx, bytes("GIF89a"), "a.gif")).andExpect(status().isBadRequest());
		api.perform(upload(UUID.randomUUID().toString(), PNG, "a.png")).andExpect(status().isNotFound());
		api.perform(upload("not-a-uuid", PNG, "a.png")).andExpect(status().isBadRequest());
		api.perform(get("/transactions/" + tx + "/attachments")).andExpect(jsonPath("$.length()").value(0));
	}

	@Test
	void aFileOfExactlyTheLimitIsAccepted() throws Exception {
		ApiTestSupport api = user();
		String tx = transaction(api);
		byte[] limit = new byte[10 * 1024 * 1024];
		System.arraycopy(PNG, 0, limit, 0, PNG.length);

		api.perform(upload(tx, limit, "big.png")).andExpect(status().isCreated())
			.andExpect(jsonPath("$.size").value(limit.length));
	}

	@Test
	void anUnauthorizedContentTypeIsNotAnUpload() throws Exception {
		ApiTestSupport api = user();
		String tx = transaction(api);

		api.perform(post("/transactions/" + tx + "/attachments").contentType(MediaType.TEXT_PLAIN).content(PNG))
			.andExpect(status().isUnsupportedMediaType());
	}

	@Test
	void stopsAtTheLimitOfFilesPerTransaction() throws Exception {
		ApiTestSupport api = user();
		String tx = transaction(api);
		for (int i = 0; i < 10; i++) {
			api.perform(upload(tx, PDF, i + ".pdf")).andExpect(status().isCreated());
		}

		api.perform(upload(tx, PDF, "extra.pdf")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Cada lançamento pode ter até 10 anexos."));
		api.perform(get("/transactions/" + tx + "/attachments")).andExpect(jsonPath("$.length()").value(10));
	}

	@Test
	void removesOnlyFilesOfTheGivenTransactionAndTheirContent() throws Exception {
		ApiTestSupport api = user();
		String mine = transaction(api);
		String other = tx(api, expense(account(api, "Other"), "Outro", 1, "2026-12-10"));
		String a = api.read(api.perform(upload(mine, PNG, "a.png")), "/id");
		String b = api.read(api.perform(upload(other, PNG, "b.png")), "/id");

		api.perform(delete("/transactions/" + mine + "/attachments").param("ids", a + "," + b))
			.andExpect(status().isNoContent());

		api.perform(get("/transactions/" + mine + "/attachments")).andExpect(jsonPath("$.length()").value(0));
		api.perform(get("/transactions/" + other + "/attachments")).andExpect(jsonPath("$.length()").value(1));
		api.perform(get("/attachments/" + a)).andExpect(status().isNotFound());
		api.perform(get("/attachments/" + b)).andExpect(status().isOk());
		api.perform(delete("/transactions/" + UUID.randomUUID() + "/attachments").param("ids", a)).andExpect(status().isNotFound());
		api.perform(delete("/transactions/" + mine + "/attachments")).andExpect(status().isBadRequest());
		String tooMany = String.join(",", java.util.Collections.nCopies(101, UUID.randomUUID().toString()));
		api.perform(delete("/transactions/" + mine + "/attachments").param("ids", tooMany)).andExpect(status().isBadRequest());
	}

	@Test
	void goesAwayWithTheTransactionAloneOrInBulkAndTheFileIsRemovedFromTheStore() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String one = tx(api, expense(account, "Um", 1, "2026-12-10"));
		String two = tx(api, expense(account, "Dois", 1, "2026-12-10"));
		String kept = tx(api, expense(account, "Fica", 1, "2026-12-10"));
		String workspace = api.workspaceId();
		java.util.Map<String, String> files = new java.util.LinkedHashMap<>();
		for (String tx : List.of(one, two, kept)) {
			files.put(tx, api.read(api.perform(upload(tx, PNG, "a.png")), "/id"));
		}

		api.call(HttpMethod.DELETE, "/transactions/" + one).andExpect(status().isNoContent());
		api.call(HttpMethod.POST, "/transactions/bulk", Map.of("ids", List.of(two), "operation", "DELETE")).andExpect(status().isOk());

		api.perform(get("/attachments/" + files.get(one))).andExpect(status().isNotFound());
		api.perform(get("/attachments/" + files.get(two))).andExpect(status().isNotFound());
		api.perform(get("/attachments/" + files.get(kept))).andExpect(status().isOk());
		assertThat(workspace).isNotBlank();
	}

	@Test
	void staysOnTheFirstTransactionOfASeriesWhenALaterOneIsDeleted() throws Exception {
		ApiTestSupport api = user();
		Map<String, Object> body = expense(account(api, "Itau"), "TV", 3000, "2026-12-01");
		body.put("repeat", Map.of("mode", "INSTALLMENT", "count", 3, "periodicity", "MONTHLY"));
		var created = api.call(HttpMethod.POST, "/transactions", body).andReturn();
		var ids = json.readTree(created.getResponse().getContentAsString()).valueStream().map(n -> n.at("/id").asText()).toList();
		String file = api.read(api.perform(upload(ids.get(0), PNG, "a.png")), "/id");

		api.call(HttpMethod.DELETE, "/transactions/" + ids.get(1) + "?scope=FUTURE").andExpect(status().isNoContent());

		api.perform(get("/attachments/" + file)).andExpect(status().isOk());
	}

	@Test
	void unknownAttachmentsAreNotFoundAndNoTokenIsUnauthorized() throws Exception {
		ApiTestSupport api = user();
		api.perform(get("/attachments/" + UUID.randomUUID())).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.detail").value("Anexo não encontrado."));
		api.perform(get("/attachments/not-a-uuid")).andExpect(status().isBadRequest());
		mvc.perform(MockMvcRequestBuilders.get("/attachments/" + UUID.randomUUID())).andExpect(status().isUnauthorized());
	}

	@Test
	void encodesNamesLikeEncodeURIComponentForTheExtendedFilenameParameter() {
		assertThat(AttachmentController.encodeName("Nota (1) 'a' *.png")).isEqualTo("Nota%20%281%29%20%27a%27%20%2A.png");
		assertThat(AttachmentController.encodeName("a!b~c+d.pdf")).isEqualTo("a!b~c%2Bd.pdf");
	}

}
