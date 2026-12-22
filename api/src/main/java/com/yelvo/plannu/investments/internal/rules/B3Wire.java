package com.yelvo.plannu.investments.internal.rules;

import com.yelvo.plannu.shared.web.ValidationMessages;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

/**
 * What travels from the browser to the server in an import of investments: the rows the browser read from the .xlsx or
 * .csv. Nothing in it is trusted: every field is checked here (shape, sizes, dates, counts) before it becomes a
 * {@link ParsedFile}. Port of decodeFiles and of the zod schema in front of it (web/src/domain/import/b3.ts).
 */
public final class B3Wire {

	public static final int MAX_FILES = 10;
	public static final int MAX_ROWS = 20_000;

	private static final int MAX_TEXT = 300;
	private static final int MAX_NAME = 200;
	private static final double MAX_QUANTITY = 1e12;
	private static final double MAX_PRICE = 1e9;
	private static final double MAX_CENTS = 1e15;
	private static final long MAX_LINE = 10_000_000;
	private static final long MAX_SKIPPED = 10_000_000;
	private static final long MAX_SAFE = 9_007_199_254_740_991L;
	private static final LocalDate FIRST = LocalDate.of(1995, 1, 1);
	private static final LocalDate LAST = LocalDate.of(2100, 1, 1);
	private static final Pattern ISO = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");

	private B3Wire() {
	}

	private static ImportFormatException fail() {
		return new ImportFormatException("Arquivo inválido. Envie de novo.");
	}

	private static ImportFormatException shape() {
		return new ImportFormatException(ValidationMessages.INVALID_INPUT);
	}

	/** A real day between 1995 and 2100. */
	public static Optional<LocalDate> day(String text) {
		if (text == null || !ISO.matcher(text).matches()) {
			return Optional.empty();
		}
		try {
			LocalDate date = LocalDate.parse(text);
			return date.isBefore(FIRST) || !date.isBefore(LAST) ? Optional.empty() : Optional.of(date);
		}
		catch (DateTimeException e) {
			return Optional.empty();
		}
	}

	/** Checks everything that came from the browser and rebuilds the files. */
	public static List<ParsedFile> decode(JsonNode input, LocalDate today) {
		if (input == null || !input.isArray() || input.isEmpty()) {
			throw new ImportFormatException("Escolha pelo menos um arquivo.");
		}
		if (input.size() > MAX_FILES) {
			throw new ImportFormatException("Envie até " + MAX_FILES + " arquivos por vez.");
		}
		List<ParsedFile> files = new ArrayList<>();
		long total = 0;
		for (JsonNode f : input) {
			if (!f.isObject() || !f.path("name").isString() || f.path("name").asString().length() > MAX_TEXT
				|| !f.path("rows").isArray() || !f.path("positions").isArray() || !isInt(f.path("skipped"), 0, MAX_SKIPPED)) {
				throw shape();
			}
			FileLayout layout = FileLayout.of(f.path("layout").isString() ? f.path("layout").asString() : "").orElseThrow(B3Wire::shape);
			JsonNode rows = f.get("rows");
			JsonNode positions = f.get("positions");
			total += rows.size() + positions.size();
			if (total > MAX_ROWS) {
				throw new ImportFormatException("São mais de 20.000 linhas. Baixe um período menor.");
			}
			List<RawRow> rawRows = new ArrayList<>();
			for (JsonNode r : rows) {
				rawRows.add(row(r, layout.source(), today));
			}
			List<PositionRow> positionRows = new ArrayList<>();
			for (JsonNode p : positions) {
				positionRows.add(position(p));
			}
			if (layout != FileLayout.POSITION && !positionRows.isEmpty()) {
				throw fail();
			}
			if (layout == FileLayout.POSITION && !rawRows.isEmpty()) {
				throw fail();
			}
			String name = f.get("name").asString();
			files.add(new ParsedFile(name.length() > MAX_NAME ? name.substring(0, MAX_NAME) : name, layout, rawRows,
				positionRows, f.get("skipped").intValue()));
		}
		return files;
	}

	private static RawRow row(JsonNode r, ImportSource source, LocalDate today) {
		if (!r.isObject() || !isInt(r.path("line"), 1, MAX_LINE) || !r.path("date").isString() || r.path("date").asString().length() > 10) {
			throw shape();
		}
		Direction direction = direction(r.path("direction"));
		String type = text(r.path("type"));
		String product = text(r.path("product"));
		String institution = optionalText(r.path("institution"));
		String market = optionalText(r.path("market"));
		Optional<LocalDate> date = day(r.get("date").asString());
		if (date.isEmpty() || date.get().isAfter(today)) {
			throw new ImportFormatException("Há uma data inválida ou no futuro no arquivo.");
		}
		Double quantity = optionalNumber(r.get("quantity"), MAX_QUANTITY);
		Double price = optionalNumber(r.get("price"), MAX_PRICE);
		Double cents = optionalNumber(r.get("totalCents"), MAX_CENTS);
		if (cents != null && cents != Math.rint(cents)) {
			throw fail();
		}
		return new RawRow(source, r.get("line").intValue(), date.get(), type, direction, product, institution, market, quantity,
			price, cents == null ? null : cents.longValue());
	}

	private static PositionRow position(JsonNode p) {
		if (!p.isObject() || !isInt(p.path("line"), 1, MAX_LINE)) {
			throw shape();
		}
		Double quantity = optionalNumber(p.get("quantity"), MAX_QUANTITY);
		if (quantity == null) {
			throw fail();
		}
		return new PositionRow(p.get("line").intValue(), text(p.path("product")), optionalText(p.path("institution")), quantity);
	}

	private static Direction direction(JsonNode node) {
		if (node.isString()) {
			for (Direction d : Direction.values()) {
				if (d.name().equalsIgnoreCase(node.asString())) {
					return d;
				}
			}
		}
		throw shape();
	}

	private static String text(JsonNode node) {
		if (!node.isString() || node.asString().length() > MAX_TEXT) {
			throw shape();
		}
		return node.asString();
	}

	private static String optionalText(JsonNode node) {
		return node.isMissingNode() || node.isNull() ? "" : text(node);
	}

	private static boolean isInt(JsonNode node, long min, long max) {
		return node.isIntegralNumber() && node.canConvertToLong() && node.longValue() >= min && node.longValue() <= max
			&& Math.abs(node.longValue()) <= MAX_SAFE;
	}

	private static Double optionalNumber(JsonNode node, double max) {
		if (node == null || node.isNull() || node.isMissingNode()) {
			return null;
		}
		if (!node.isNumber() || !Double.isFinite(node.doubleValue()) || node.doubleValue() < 0 || node.doubleValue() > max) {
			throw shape();
		}
		return node.doubleValue();
	}

}
