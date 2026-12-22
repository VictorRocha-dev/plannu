package com.yelvo.plannu.ledger.internal.rules;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Rules of a transaction's attachments. Port of web/src/domain/attachments.ts: the same limits, the same messages,
 * and the same distrust of whatever the client says about the file.
 */
public final class Attachments {

	public static final int MAX_BYTES = 10 * 1024 * 1024;
	public static final int MAX_PER_TRANSACTION = 10;
	/** What one workspace may keep in attachments, in bytes (500 MB); a server sets its own with plannu.attachments.workspace-quota-bytes. */
	public static final long DEFAULT_QUOTA_BYTES = 500L * 1024 * 1024;
	/** How many leading bytes {@link #typeOf} needs. */
	public static final int SIGNATURE_BYTES = 64;

	public static final String ERROR_EMPTY = "O arquivo está vazio.";
	public static final String ERROR_SIZE = "Cada arquivo pode ter até 10 MB.";
	public static final String ERROR_COUNT = "Cada lançamento pode ter até " + MAX_PER_TRANSACTION + " anexos.";
	public static final String ERROR_TYPE = "Envie imagens (PNG, JPG, WEBP, HEIC) ou PDF.";

	/** The refusal for a workspace whose files would pass the quota. */
	public static String errorQuota(long quotaBytes) {
		return "Seus anexos passaram do limite de " + (quotaBytes / (1024 * 1024)) + " MB. Exclua anexos que não usa mais para enviar novos.";
	}

	private static final List<String> HEIC_BRANDS = List.of("heic", "heix", "heim", "heis", "hevc", "hevx");
	private static final Pattern FOLDERS = Pattern.compile("[\\\\/]");
	private static final Pattern FORBIDDEN = Pattern.compile("[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\"<>:|?*]");
	private static final Pattern SPACES = Pattern.compile("\\s+", Pattern.UNICODE_CHARACTER_CLASS);
	private static final Pattern LEADING_DOTS = Pattern.compile("^\\.+");

	private Attachments() {
	}

	/** File type by its leading bytes; empty when it is none of the accepted ones. The name and the declared type are never trusted. */
	public static Optional<AttachmentMime> typeOf(byte[] bytes) {
		if (starts(bytes, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
			return Optional.of(AttachmentMime.PNG);
		}
		if (starts(bytes, 0xff, 0xd8, 0xff)) {
			return Optional.of(AttachmentMime.JPEG);
		}
		if ("RIFF".equals(text(bytes, 0, 4)) && "WEBP".equals(text(bytes, 8, 12))) {
			return Optional.of(AttachmentMime.WEBP);
		}
		if ("%PDF-".equals(text(bytes, 0, 5))) {
			return Optional.of(AttachmentMime.PDF);
		}
		if ("ftyp".equals(text(bytes, 4, 8))) {
			// ISO media box: the main brand, then the compatible ones. The generic "mif1" also opens AVIF files,
			// so look for a HEIC brand.
			long declared = bytes.length >= 4
				? ((long) (bytes[0] & 0xff) << 24 | (bytes[1] & 0xff) << 16 | (bytes[2] & 0xff) << 8 | (bytes[3] & 0xff))
				: 0;
			long boxEnd = Math.min(Math.min(bytes.length, SIGNATURE_BYTES), declared);
			for (int at = 8; at + 4 <= boxEnd; at += 4) {
				if (at != 12 && HEIC_BRANDS.contains(text(bytes, at, at + 4))) {
					return Optional.of(AttachmentMime.HEIC);
				}
			}
		}
		return Optional.empty();
	}

	/**
	 * Plain file name: no folders, control or reserved characters, up to 120 characters, ending with an extension of
	 * its real type.
	 */
	public static String safeName(String name, AttachmentMime mime) {
		String[] parts = FOLDERS.split(name == null ? "" : name, -1);
		String last = parts.length == 0 ? "" : parts[parts.length - 1];
		String clean = LEADING_DOTS.matcher(SPACES.matcher(FORBIDDEN.matcher(last).replaceAll("")).replaceAll(" ").strip())
			.replaceFirst("");
		int dot = clean.lastIndexOf('.');
		boolean known = dot > 0 && mime.extensions().contains(clean.substring(dot + 1).toLowerCase());
		String stem = known ? clean.substring(0, dot) : clean;
		int[] points = stem.codePoints().limit(120).toArray();
		String base = new String(points, 0, points.length).strip();
		if (base.isEmpty()) {
			base = "anexo";
		}
		return base + "." + (known ? clean.substring(dot + 1) : mime.extensions().get(0));
	}

	private static boolean starts(byte[] bytes, int... signature) {
		if (bytes.length < signature.length) {
			return false;
		}
		for (int i = 0; i < signature.length; i++) {
			if ((bytes[i] & 0xff) != signature[i]) {
				return false;
			}
		}
		return true;
	}

	/** Bytes [from, to) as characters; shorter when the content ends first, like Uint8Array#subarray. */
	private static String text(byte[] bytes, int from, int to) {
		int end = Math.min(to, bytes.length);
		if (from >= end) {
			return "";
		}
		return new String(Arrays.copyOfRange(bytes, from, end), StandardCharsets.ISO_8859_1);
	}

}
