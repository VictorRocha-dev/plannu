package com.yelvo.plannu.ledger.internal.rules;

import com.yelvo.plannu.shared.hash.Cyrb53;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Text pieces shared by the statement parsers (OFX and CSV): decoding, amounts, dates and descriptions. Port of
 * web/src/domain/import/statement-text.ts. Pure, no I/O. The file is untrusted: nothing here trusts what it declares.
 */
public final class StatementText {

	public enum Encoding {
		UTF_8, UTF_16LE, WINDOWS_1252
	}

	public record Decoded(String text, Encoding encoding) {
	}

	public record Installment(int number, int total) {
	}

	public enum DateFormat {
		DMY, YMD
	}

	public enum Decimal {
		COMMA, DOT, AUTO
	}

	/** Longest description a parser keeps: the app saves 120, the rest of a hostile file is never read by the rules. */
	public static final int MAX_DESCRIPTION = 1000;

	private static final Charset WINDOWS_1252 = Charset.forName("windows-1252");

	private StatementText() {
	}

	private static Optional<String> utf8(byte[] bytes, int from) {
		try {
			return Optional.of(StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
				.onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes, from, bytes.length - from)).toString());
		}
		catch (CharacterCodingException e) {
			return Optional.empty();
		}
	}

	private static String latin(byte[] bytes, int from) {
		return new String(bytes, from, bytes.length - from, WINDOWS_1252);
	}

	/** Whether the bytes hold non-ASCII text that is valid UTF-8 (Latin-1 text almost never is). */
	private static boolean looksUtf8(byte[] bytes) {
		boolean high = false;
		for (byte b : bytes) {
			if (b < 0) {
				high = true;
				break;
			}
		}
		return high && utf8(bytes, 0).isPresent();
	}

	/**
	 * Decodes a file. {@code declared} is what the file says (OFX CHARSET/ENCODING header, XML prologue); banks get it wrong
	 * often enough that the bytes win: a file declared Latin-1 that is valid UTF-8 is read as UTF-8, and a file declared UTF-8
	 * that is not falls back to windows-1252 (a superset of ISO-8859-1 used by Brazilian banks).
	 */
	public static Decoded decodeBytes(byte[] bytes, Encoding declared) {
		if (bytes.length >= 3 && (bytes[0] & 0xff) == 0xef && (bytes[1] & 0xff) == 0xbb && (bytes[2] & 0xff) == 0xbf) {
			return utf8OrLatin(bytes, 3);
		}
		if (bytes.length >= 2 && (bytes[0] & 0xff) == 0xff && (bytes[1] & 0xff) == 0xfe) {
			return new Decoded(new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16LE), Encoding.UTF_16LE);
		}
		if (declared == Encoding.WINDOWS_1252 && !looksUtf8(bytes)) {
			return new Decoded(latin(bytes, 0), Encoding.WINDOWS_1252);
		}
		return utf8OrLatin(bytes, 0);
	}

	private static Decoded utf8OrLatin(byte[] bytes, int from) {
		return utf8(bytes, from).map(text -> new Decoded(text, Encoding.UTF_8))
			.orElseGet(() -> new Decoded(latin(bytes, from), Encoding.WINDOWS_1252));
	}

	/** Maps a charset name to the decoder used. Unknown names: null (the bytes decide). */
	public static Encoding encodingFromName(String name) {
		String n = (name == null ? "" : name).strip().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
		if (n.isEmpty() || n.equals("none")) {
			return null;
		}
		if (n.equals("utf8") || n.equals("unicode")) {
			return Encoding.UTF_8;
		}
		if (Set.of("1252", "windows1252", "cp1252", "iso88591", "latin1", "8859", "usascii", "ascii").contains(n)) {
			return Encoding.WINDOWS_1252;
		}
		return null;
	}

	private static final Pattern PARENTHESES = Pattern.compile("^\\(.*\\)$", Pattern.DOTALL);
	private static final Pattern MONEY_CHARS = Pattern.compile("^[\\d.,]+$");

	/**
	 * Amount text to signed cents, or null. Accepts "1.234,56", "-12.50", "R$ -1.234,56", "(12,50)", "12,50-", "12,50 D" / "C".
	 * {@code decimal} says which separator is the decimal one; AUTO takes the last separator when both appear, and a lone
	 * comma or dot.
	 */
	public static Long parseAmountCents(String raw, Decimal decimal) {
		String text = raw.strip().replace('\u00a0', ' ');
		if (text.isEmpty()) {
			return null;
		}
		boolean negative = false;
		if (PARENTHESES.matcher(text).matches()) {
			negative = true;
			text = text.substring(1, text.length() - 1);
		}
		// "12,50 D" or "12,50C": done by hand, a "\\s*" regex is quadratic on a long run of spaces.
		char last = text.isEmpty() ? ' ' : text.charAt(text.length() - 1);
		if (last == 'D' || last == 'd' || last == 'C' || last == 'c') {
			if (last == 'D' || last == 'd') {
				negative = !negative;
			}
			int end = text.length() - 1;
			while (end > 0 && isAsciiSpace(text.charAt(end - 1))) {
				end--;
			}
			text = text.substring(0, end);
		}
		text = text.replaceAll("(?i)R\\$", "").replaceAll("\\s+", "");
		if (text.endsWith("-")) {
			negative = !negative;
			text = text.substring(0, text.length() - 1);
		}
		if (text.startsWith("-")) {
			negative = !negative;
			text = text.substring(1);
		}
		else if (text.startsWith("+")) {
			text = text.substring(1);
		}
		if (!MONEY_CHARS.matcher(text).matches() || !text.matches(".*\\d.*")) {
			return null;
		}
		Character sep;
		if (decimal == Decimal.COMMA) {
			sep = ',';
		}
		else if (decimal == Decimal.DOT) {
			sep = '.';
		}
		else {
			int lastComma = text.lastIndexOf(',');
			int lastDot = text.lastIndexOf('.');
			sep = lastComma < 0 && lastDot < 0 ? null : lastComma > lastDot ? ',' : '.';
			// "1.234.567" (dots only, more than one) is grouping, not a decimal.
			if (sep != null && count(text, sep) > 1) {
				sep = null;
			}
		}
		Character thousands = sep == null ? null : sep == ',' ? '.' : ',';
		text = thousands != null ? text.replace(String.valueOf(thousands), "") : text.replaceAll("[.,]", "");
		String whole = text;
		String fraction = "";
		if (sep != null) {
			String[] parts = text.split(Pattern.quote(String.valueOf(sep)), -1);
			if (parts.length > 2) {
				return null;
			}
			whole = parts[0];
			fraction = parts.length > 1 ? parts[1] : "";
		}
		if (!whole.matches("\\d*") || !fraction.matches("\\d*")) {
			return null;
		}
		String digits = (fraction + "000").substring(0, 3);
		if (whole.length() > 15) {
			return null;
		}
		long cents = (whole.isEmpty() ? 0 : Long.parseLong(whole)) * 100 + Long.parseLong(digits.substring(0, 2));
		if (digits.charAt(2) >= '5') {
			cents += 1;
		}
		return negative && cents != 0 ? -cents : cents;
	}

	private static boolean isAsciiSpace(char c) {
		return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' || c == 0x0b;
	}

	/** Cuts a description a parser read to {@link #MAX_DESCRIPTION} characters. */
	public static String boundDescription(String value) {
		return value.length() > MAX_DESCRIPTION ? value.substring(0, MAX_DESCRIPTION) : value;
	}

	private static int count(String text, char c) {
		int n = 0;
		for (int i = 0; i < text.length(); i++) {
			if (text.charAt(i) == c) {
				n++;
			}
		}
		return n;
	}

	private static Optional<LocalDate> iso(int y, int m, int d) {
		if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1) {
			return Optional.empty();
		}
		try {
			return Optional.of(LocalDate.of(y, m, d));
		}
		catch (DateTimeException e) {
			return Optional.empty();
		}
	}

	private static final Pattern YMD = Pattern.compile("^(\\d{4})[-/.]?(\\d{2})[-/.]?(\\d{2})(?:$|[T\\s])");
	private static final Pattern DMY = Pattern.compile("^(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{2}|\\d{4})(?:$|\\s)");

	/** "31/12/2026", "31-12-26", "31.12.2026" (DMY) or "2026-12-31", "2026-12-31T10:00:00", "20261231" (YMD) to a date. */
	public static Optional<LocalDate> parseDateText(String raw, DateFormat format) {
		String text = raw.strip();
		if (format == DateFormat.YMD) {
			Matcher m = YMD.matcher(text);
			return m.find() ? iso(Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3))) : Optional.empty();
		}
		Matcher m = DMY.matcher(text);
		if (!m.find()) {
			return Optional.empty();
		}
		int year = m.group(3).length() == 2 ? 2000 + Integer.parseInt(m.group(3)) : Integer.parseInt(m.group(3));
		return iso(year, Integer.parseInt(m.group(2)), Integer.parseInt(m.group(1)));
	}

	/** The format that reads every non-empty sample, or null. */
	public static DateFormat guessDateFormat(List<String> samples) {
		List<String> filled = samples.stream().map(String::strip).filter(s -> !s.isEmpty()).toList();
		if (filled.isEmpty()) {
			return null;
		}
		for (DateFormat format : DateFormat.values()) {
			if (filled.stream().allMatch(s -> parseDateText(s, format).isPresent())) {
				return format;
			}
		}
		return null;
	}

	private static final List<Pattern> INSTALLMENT_PATTERNS = List.of(
		Pattern.compile("\\bparc(?:ela)?\\.?\\s*(\\d{1,2})\\s*(?:/|de)\\s*(\\d{1,2})\\b", Pattern.CASE_INSENSITIVE),
		Pattern.compile("\\((\\d{1,2})\\s*/\\s*(\\d{1,2})\\)"),
		Pattern.compile("\\s(\\d{2})/(\\d{2})\\s*$"));

	/** "PARC 02/10", "Parcela 2/10", "(2/10)" or a trailing " 02/10" is 2 of 10. */
	public static Installment installmentOf(String description) {
		for (Pattern pattern : INSTALLMENT_PATTERNS) {
			Matcher m = pattern.matcher(description);
			if (!m.find()) {
				continue;
			}
			int number = Integer.parseInt(m.group(1));
			int total = Integer.parseInt(m.group(2));
			if (number >= 1 && total >= 2 && total <= 72 && number <= total) {
				return new Installment(number, total);
			}
		}
		return null;
	}

	private static final Pattern PAYMENT_A = Pattern.compile("\\b(pagamento|pagto|pgto|pag)\\b.{0,120}\\b(recebido|efetuado|fatura|obrigado|em \\d{1,2})\\b");
	private static final Pattern PAYMENT_B = Pattern.compile("\\bpagamento (de|da) fatura\\b");

	/** A payment of the bill as it shows on a card statement ("PAGAMENTO RECEBIDO", "Pagamento em 05 NOV", "PAGTO FATURA"). */
	public static boolean isCardPayment(String description, long amountCents) {
		if (amountCents <= 0) {
			return false;
		}
		// Bounded before the patterns run: the rule only needs the start of a description.
		String d = foldText(boundDescription(description));
		return PAYMENT_A.matcher(d).find() || d.equals("pagamento") || PAYMENT_B.matcher(d).find();
	}

	/** Lowercase, no accents, no punctuation, single spaces. */
	public static String foldText(String value) {
		return Normalizer.normalize(value, Normalizer.Form.NFD).replaceAll("[\\u0300-\\u036f]", "").toLowerCase(Locale.ROOT)
			.replaceAll("[^a-z0-9]+", " ").strip();
	}

	/** Words that say how money moved, not with whom: left out when comparing descriptions. */
	private static final Set<String> NOISE = new java.util.HashSet<>(java.util.Arrays.asList(("pix enviado enviada recebido recebida transf transferencia ted doc compra compras "
		+ "cartao debito credito pagamento pagto pgto pag boleto deb cred de da do das dos em para no na com por via elo visa "
		+ "master mastercard int parc parcela tit ltda sa me eireli app www com br").split(" ")));

	/** Meaningful words of a description: no installment marker, no digits, no noise words. */
	public static List<String> descriptionWords(String description) {
		String text = description;
		for (Pattern pattern : INSTALLMENT_PATTERNS) {
			text = pattern.matcher(text).replaceAll(" ");
		}
		String folded = foldText(text);
		List<String> out = new ArrayList<>();
		if (folded.isEmpty()) {
			return out;
		}
		for (String w : folded.split(" ")) {
			if (w.length() >= 2 && !w.matches(".*\\d.*") && !NOISE.contains(w)) {
				out.add(w);
			}
		}
		return out;
	}

	/** Key used to find the category of past transactions: the first two meaningful words. */
	public static String descriptionKey(String description) {
		return String.join(" ", descriptionWords(description).stream().limit(2).toList());
	}

	/** A description read once for comparing: its meaningful words, joined, and as a set. */
	public record Described(List<String> words, String joined, Set<String> set) {
	}

	public static Described describe(String description) {
		List<String> words = descriptionWords(description);
		return new Described(words, String.join(" ", words), new LinkedHashSet<>(words));
	}

	/** Whether two descriptions talk about the same thing: one contains the other, or they share a third of their words. */
	public static boolean similarDescriptions(String a, String b) {
		return similarDescriptions(describe(a), describe(b));
	}

	/** The same, for descriptions already read: comparing one against thousands does not read it thousands of times. */
	public static boolean similarDescriptions(Described a, Described b) {
		if (a.words().isEmpty() || b.words().isEmpty()) {
			return false;
		}
		if (a.joined().contains(b.joined()) || b.joined().contains(a.joined())) {
			return true;
		}
		Set<String> sa = a.set();
		Set<String> sb = b.set();
		long shared = sa.stream().filter(w -> sb.contains(w) && w.length() >= 3).count();
		Set<String> union = new LinkedHashSet<>(sa);
		union.addAll(sb);
		return shared > 0 && (double) shared / union.size() >= 1.0 / 3;
	}

	/** Description as it is saved: single spaces, at most 120 characters. */
	public static String cleanDescription(String value) {
		String text = value.replaceAll("\\s+", " ").strip();
		return text.length() > 120 ? text.substring(0, 120) : text;
	}

	/** Stable 53-bit string hash (cyrb53) in base 36: the same line always gets the same key. */
	public static String stableHash(String value) {
		return Cyrb53.hash(value, 0);
	}

}
