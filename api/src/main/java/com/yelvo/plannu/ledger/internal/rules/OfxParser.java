package com.yelvo.plannu.ledger.internal.rules;

import java.nio.charset.StandardCharsets;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * OFX statements: 1.x (SGML, header block, elements without closing tags) and 2.x (XML). Bank (BANKMSGSRSV1) and credit
 * card (CREDITCARDMSGSRSV1) statements. Port of web/src/domain/import/ofx.ts. Pure, no I/O. The file is untrusted: it is
 * only read for text between tags, and no entity beyond the five of XML (and numeric ones) is expanded.
 */
public final class OfxParser {

	public enum Kind {
		BANK, CARD, UNKNOWN
	}

	/**
	 * @param kind which kind of statement the file holds; UNKNOWN when it has neither block
	 * @param start period the bank says the file covers
	 * @param skipped lines left out (no date or amount, balance lines)
	 */
	public record Statement(Kind kind, StatementText.Encoding encoding, String currency, LocalDate start, LocalDate end,
			List<Statements.Line> lines, int skipped) {
	}

	public static final class OfxException extends RuntimeException {

		public OfxException(String message) {
			super(message);
		}

	}

	private static final Pattern ENTITY = Pattern.compile("&(#x[0-9a-f]+|#\\d+|[a-z]+);", Pattern.CASE_INSENSITIVE);
	private static final Pattern XML_ENCODING = Pattern.compile("<\\?xml[^>]*encoding\\s*=\\s*[\"']([^\"']+)[\"']", Pattern.CASE_INSENSITIVE);
	private static final Pattern HEADER_ENCODING = Pattern.compile("^\\s*ENCODING\\s*:\\s*(\\S+)", Pattern.CASE_INSENSITIVE | Pattern.MULTILINE);
	private static final Pattern HEADER_CHARSET = Pattern.compile("^\\s*CHARSET\\s*:\\s*(\\S+)", Pattern.CASE_INSENSITIVE | Pattern.MULTILINE);
	private static final Pattern OFX_DATE = Pattern.compile("^(\\d{4})(\\d{2})(\\d{2})");
	private static final Set<String> DEBIT_TYPES = Set.of("DEBIT", "CHECK", "FEE", "SRVCHG", "ATM", "POS", "DIRECTDEBIT", "REPEATPMT", "CASH");

	private OfxParser() {
	}

	private static String decodeEntities(String value) {
		Matcher m = ENTITY.matcher(value);
		StringBuilder out = new StringBuilder();
		while (m.find()) {
			String name = m.group(1);
			String replacement = m.group();
			if (name.charAt(0) == '#') {
				try {
					int code = Character.toLowerCase(name.charAt(1)) == 'x' ? Integer.parseInt(name.substring(2), 16) : Integer.parseInt(name.substring(1));
					if (code > 0 && code < 0x110000) {
						replacement = new String(Character.toChars(code));
					}
				}
				catch (NumberFormatException ignored) {
					// Left as it came.
				}
			}
			else {
				replacement = switch (name.toLowerCase(Locale.ROOT)) {
					case "amp" -> "&";
					case "lt" -> "<";
					case "gt" -> ">";
					case "quot" -> "\"";
					case "apos" -> "'";
					case "nbsp" -> " ";
					default -> replacement;
				};
			}
			m.appendReplacement(out, Matcher.quoteReplacement(replacement));
		}
		m.appendTail(out);
		return out.toString();
	}

	/** Charset the file declares: CHARSET/ENCODING of a 1.x header, or the XML prologue's encoding. */
	public static StatementText.Encoding declaredEncoding(String head) {
		Matcher xml = XML_ENCODING.matcher(head);
		if (xml.find()) {
			return StatementText.encodingFromName(xml.group(1));
		}
		Matcher encoding = HEADER_ENCODING.matcher(head);
		Matcher charset = HEADER_CHARSET.matcher(head);
		String enc = encoding.find() ? encoding.group(1) : null;
		String cs = charset.find() ? charset.group(1) : null;
		if (enc != null && Pattern.compile("utf-?8|unicode", Pattern.CASE_INSENSITIVE).matcher(enc).find()) {
			return StatementText.Encoding.UTF_8;
		}
		StatementText.Encoding byCharset = StatementText.encodingFromName(cs);
		return byCharset != null ? byCharset : StatementText.encodingFromName(enc);
	}

	/** Value of the first {@code <TAG>} in a block: closed or not, up to the next tag or line break. */
	private static String field(String block, String tag) {
		Matcher m = Pattern.compile("<" + tag + ">([^<\\r\\n]*)", Pattern.CASE_INSENSITIVE).matcher(block);
		if (!m.find()) {
			return null;
		}
		String value = decodeEntities(m.group(1)).strip();
		return value.isEmpty() ? null : value;
	}

	/** OFX date "20261105", "20261105120000", "20261105120000.000[-3:BRT]" to the calendar day the bank wrote, without shifting zones. */
	public static Optional<LocalDate> ofxDate(String value) {
		Matcher m = OFX_DATE.matcher(value == null ? "" : value.strip());
		if (!m.find()) {
			return Optional.empty();
		}
		int y = Integer.parseInt(m.group(1));
		int mo = Integer.parseInt(m.group(2));
		int d = Integer.parseInt(m.group(3));
		if (y < 1990 || y > 2100) {
			return Optional.empty();
		}
		try {
			return Optional.of(LocalDate.of(y, mo, d));
		}
		catch (DateTimeException e) {
			return Optional.empty();
		}
	}

	/** Transaction blocks: each {@code <STMTTRN>} up to its closing tag, the next one or the end of the list (some banks never close it). */
	private static List<String> transactionBlocks(String body) {
		String[] parts = Pattern.compile("<STMTTRN>", Pattern.CASE_INSENSITIVE).split(body, -1);
		return Arrays.stream(parts).skip(1).map(part -> Pattern.compile("</STMTTRN>|</BANKTRANLIST>", Pattern.CASE_INSENSITIVE).split(part, 2)[0]).toList();
	}

	private record Raw(String type, LocalDate date, Long amount, String fitid, String memo, String name, String checknum) {
	}

	public static Statement parse(byte[] bytes) {
		// The header is ASCII in every version: read it before choosing the decoder.
		String head = new String(bytes, 0, Math.min(bytes.length, 2048), StandardCharsets.ISO_8859_1);
		StatementText.Decoded decoded = StatementText.decodeBytes(bytes, declaredEncoding(head));
		String text = decoded.text();
		Matcher start = Pattern.compile("<OFX>", Pattern.CASE_INSENSITIVE).matcher(text);
		if (!start.find()) {
			throw new OfxException("Este arquivo não parece ser um OFX.");
		}
		String body = text.substring(start.start());

		Kind kind = Pattern.compile("<CREDITCARDMSGSRSV1>|<CCSTMTRS>", Pattern.CASE_INSENSITIVE).matcher(body).find() ? Kind.CARD
			: Pattern.compile("<BANKMSGSRSV1>|<STMTRS>", Pattern.CASE_INSENSITIVE).matcher(body).find() ? Kind.BANK : Kind.UNKNOWN;
		List<Raw> raw = new ArrayList<>();
		for (String block : transactionBlocks(body)) {
			String type = field(block, "TRNTYPE");
			String date = field(block, "DTPOSTED") != null ? field(block, "DTPOSTED") : field(block, "DTUSER");
			String amount = field(block, "TRNAMT");
			String name = field(block, "NAME") != null ? field(block, "NAME") : field(block, "PAYEE");
			raw.add(new Raw(type == null ? null : type.toUpperCase(Locale.ROOT), ofxDate(date).orElse(null),
				StatementText.parseAmountCents(amount == null ? "" : amount, StatementText.Decimal.AUTO), field(block, "FITID"),
				field(block, "MEMO"), name, field(block, "CHECKNUM")));
		}
		// Most banks sign the amounts; a few write them all positive and let TRNTYPE tell the direction.
		boolean unsigned = raw.stream().anyMatch(r -> r.amount() != null && r.amount() > 0 && r.type() != null && DEBIT_TYPES.contains(r.type()))
			&& raw.stream().noneMatch(r -> r.amount() != null && r.amount() < 0);

		List<Statements.Line> lines = new ArrayList<>();
		int skipped = 0;
		for (int i = 0; i < raw.size(); i++) {
			Raw r = raw.get(i);
			String described = StatementText.boundDescription(describe(r.name(), r.memo()));
			String description = !described.isEmpty() ? described : r.checknum() != null ? "Cheque " + r.checknum() : r.type() == null ? "" : r.type();
			if (r.date() == null || r.amount() == null || Statements.isBalanceLine(description, r.amount())) {
				skipped++;
				continue;
			}
			long amount = unsigned && r.type() != null && DEBIT_TYPES.contains(r.type()) ? -Math.abs(r.amount()) : r.amount();
			lines.add(new Statements.Line(i + 1, r.date(), description.isEmpty() ? "Sem descrição" : description, amount, r.fitid()));
		}
		return new Statement(kind, decoded.encoding(), field(body, "CURDEF"), ofxDate(field(body, "DTSTART")).orElse(null),
			ofxDate(field(body, "DTEND")).orElse(null), lines, skipped);
	}

	/** NAME and MEMO together when they say different things; the one there is otherwise. */
	private static String describe(String name, String memo) {
		String n = name == null ? "" : name.replaceAll("\\s+", " ").strip();
		String m = memo == null ? "" : memo.replaceAll("\\s+", " ").strip();
		if (n.isEmpty()) {
			return m;
		}
		if (m.isEmpty()) {
			return n;
		}
		String ln = n.toLowerCase(Locale.ROOT);
		String lm = m.toLowerCase(Locale.ROOT);
		if (lm.contains(ln)) {
			return m;
		}
		if (ln.contains(lm)) {
			return n;
		}
		return n + " - " + m;
	}

	/** Whether the bytes look like an OFX file (any version). */
	public static boolean isOfx(byte[] bytes) {
		String head = new String(bytes, 0, Math.min(bytes.length, 4096), StandardCharsets.ISO_8859_1);
		return Pattern.compile("OFXHEADER|<OFX>", Pattern.CASE_INSENSITIVE).matcher(head).find();
	}

}
