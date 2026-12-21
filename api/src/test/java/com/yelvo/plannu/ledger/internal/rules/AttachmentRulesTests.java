package com.yelvo.plannu.ledger.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/**
 * Same inputs and expected outputs as the "attachment type" block of web/test/attachments.test.ts.
 */
class AttachmentRulesTests {

	/** Like the bytes() helper of the Vitest file: numbers are bytes, strings are their characters; 1,2,3,4 follow. */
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
	private static final byte[] HEIC = bytes(0, 0, 0, 24, "ftypmif1", 0, 0, 0, 0, "mif1heic");
	private static final byte[] AVIF = bytes(0, 0, 0, 24, "ftypmif1", 0, 0, 0, 0, "mif1avif");

	@Test
	void readsTheTypeFromTheContent() {
		assertThat(Attachments.typeOf(PNG)).contains(AttachmentMime.PNG);
		assertThat(Attachments.typeOf(bytes(0xff, 0xd8, 0xff, 0xe0))).contains(AttachmentMime.JPEG);
		assertThat(Attachments.typeOf(bytes("RIFF", 0, 0, 0, 0, "WEBP"))).contains(AttachmentMime.WEBP);
		assertThat(Attachments.typeOf(HEIC)).contains(AttachmentMime.HEIC);
		assertThat(Attachments.typeOf(PDF)).contains(AttachmentMime.PDF);
	}

	@Test
	void refusesAnythingElseIncludingLookAlikes() {
		for (byte[] content : new byte[][] {bytes("<html>"), bytes("<svg"), bytes("MZ"), bytes("RIFF", 0, 0, 0, 0, "WAVE"),
				AVIF, bytes("GIF89a"), new byte[0]}) {
			assertThat(Attachments.typeOf(content)).isEqualTo(Optional.empty());
		}
	}

	@Test
	void keepsAPlainFileNameWithAnExtensionOfTheRealType() {
		assertThat(Attachments.safeName("Nota fiscal março.PDF", AttachmentMime.PDF)).isEqualTo("Nota fiscal março.PDF");
		assertThat(Attachments.safeName("..\\..\\windows/evil\r\n\".exe", AttachmentMime.PNG)).isEqualTo("evil.exe.png");
		assertThat(Attachments.safeName("", AttachmentMime.JPEG)).isEqualTo("anexo.jpg");
		assertThat(Attachments.safeName("a".repeat(300) + ".pdf", AttachmentMime.PDF)).hasSize(124);
	}

	@Test
	void neverTrustsTheDeclaredNameMoreThanTheContent() {
		assertThat(Attachments.safeName(null, AttachmentMime.PNG)).isEqualTo("anexo.png");
		assertThat(Attachments.safeName(".hidden", AttachmentMime.PNG)).isEqualTo("hidden.png");
		assertThat(Attachments.safeName("photo.HEIF", AttachmentMime.HEIC)).isEqualTo("photo.HEIF");
		assertThat(Attachments.safeName("a  b\t c.png", AttachmentMime.PNG)).isEqualTo("a b c.png");
	}

	@Test
	void sharesTheLimitsOfTheWebApp() {
		assertThat(Attachments.MAX_BYTES).isEqualTo(10 * 1024 * 1024);
		assertThat(Attachments.MAX_PER_TRANSACTION).isEqualTo(10);
		assertThat(Attachments.ERROR_COUNT).isEqualTo("Cada lançamento pode ter até 10 anexos.");
	}

}
