package com.yelvo.plannu.investments.internal.rules;

import com.yelvo.plannu.shared.hash.Cyrb53;
import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Meaning of the rows of the files of the B3 and of a plain CSV: what a row is, which asset it belongs to and the key
 * that identifies it. Port of web/src/domain/import/b3.ts (the reading of the sheets stays in the browser, which sends the
 * rows). Pure functions.
 */
public final class B3Rows {

	private static final Pattern MARKS = Pattern.compile("[\\u0300-\\u036f]");
	private static final Pattern SPACES = Pattern.compile("\\s+", Pattern.UNICODE_CHARACTER_CLASS);
	/** JavaScript's \s. */
	private static final String WS = "[\\s\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]";
	private static final Pattern TICKER = Pattern.compile("^" + WS + "*([A-Z]{4}\\d{1,2}F?)" + WS + "*(?:-|$)");
	private static final Pattern FRACTIONAL = Pattern.compile("^[A-Z]{4}\\d{1,2}F$");
	private static final Pattern ENDING = Pattern.compile("(\\d{1,2})$");
	private static final Pattern FII_WORDS = Pattern.compile("\\bFII\\b|IMOBILI|FDO INV IMOB|FUNDO DE INVESTIMENTO IMOB");
	private static final Pattern ETF_WORDS = Pattern.compile("\\bETF\\b|ISHARES|FUNDO DE INDICE|FUNDO DE ÍNDICE|\\bINDICE\\b|ÍNDICE");

	/** Trades on these markets are papers held; options, futures and forward contracts are not. */
	private static final List<String> SPOT_MARKETS = List.of("mercado a vista", "mercado fracionario", "a vista", "fracionario");

	private static final int MAX_NAME = 120;

	private static final List<Map.Entry<String, FixedProduct>> FIXED_PREFIXES = List.of(
		Map.entry("tesouro", FixedProduct.TREASURY), Map.entry("cdb", FixedProduct.CDB), Map.entry("lci", FixedProduct.LCI),
		Map.entry("lca", FixedProduct.LCA), Map.entry("deb", FixedProduct.DEBENTURE),
		Map.entry("debenture", FixedProduct.DEBENTURE), Map.entry("cri", FixedProduct.OTHER),
		Map.entry("cra", FixedProduct.OTHER), Map.entry("lc", FixedProduct.OTHER), Map.entry("lf", FixedProduct.OTHER));

	private B3Rows() {
	}

	/** Lowercase, without accents and with single spaces: how headers and types are compared. */
	public static String normalize(String text) {
		String folded = MARKS.matcher(Normalizer.normalize(text, Normalizer.Form.NFD)).replaceAll("").toLowerCase(Locale.ROOT);
		return SPACES.matcher(folded).replaceAll(" ").strip();
	}

	// ---- meaning of a row

	/** What a row means for the portfolio. */
	public static Classified classify(ImportSource source, String rawType, Direction direction, String market) {
		String type = normalize(rawType);
		if (source == ImportSource.TRADE) {
			if (!SPOT_MARKETS.contains(normalize(market))) {
				return new Classified(RowKind.IGNORED, rawType + " (" + (market.isEmpty() ? "outro mercado" : market) + ")");
			}
			return direction == Direction.IN ? new Classified(RowKind.BUY, "Compra") : new Classified(RowKind.SELL, "Venda");
		}
		if (type.startsWith("direito de subscricao") || type.startsWith("direitos de subscricao") || type.startsWith("cessao de direitos")) {
			return new Classified(RowKind.RIGHTS, rawType);
		}
		Classified found = movement(type, direction);
		if (found == null) {
			return new Classified(RowKind.IGNORED, rawType);
		}
		// Money that comes back out of a provento is a correction the person should look at, not a provento.
		if ((found.kind() == RowKind.INCOME || found.kind() == RowKind.FRACTION_SALE) && direction == Direction.OUT) {
			return new Classified(RowKind.IGNORED, rawType);
		}
		return found;
	}

	public static Classified classify(RawRow row) {
		return classify(row.source(), row.type(), row.direction(), row.market());
	}

	private static Classified movement(String type, Direction direction) {
		return switch (type) {
			case "transferencia - liquidacao" -> direction == Direction.IN ? new Classified(RowKind.BUY, "Compra") : new Classified(RowKind.SELL, "Venda");
			case "compra" -> new Classified(RowKind.BUY, "Compra");
			case "venda" -> new Classified(RowKind.SELL, "Venda");
			case "rendimento" -> new Classified(RowKind.INCOME, "Rendimento");
			case "dividendo" -> new Classified(RowKind.INCOME, "Dividendo");
			case "juros sobre capital proprio" -> new Classified(RowKind.INCOME, "JCP");
			case "juros" -> new Classified(RowKind.INCOME, "Juros");
			case "bonificacao em ativos" -> new Classified(RowKind.ADJUST, "Bonificação");
			case "desdobro" -> new Classified(RowKind.ADJUST, "Desdobramento");
			case "grupamento" -> new Classified(RowKind.ADJUST, "Grupamento");
			case "fracao em ativos" -> new Classified(RowKind.ADJUST, "Fração");
			case "leilao de fracao" -> new Classified(RowKind.FRACTION_SALE, "Leilão de fração");
			case "atualizacao" -> new Classified(RowKind.UPDATE, "Atualização");
			case "transferencia" -> new Classified(RowKind.TRANSFER, "Transferência");
			case "resgate" -> new Classified(RowKind.REDEMPTION, "Resgate");
			case "resgate antecipado" -> new Classified(RowKind.REDEMPTION, "Resgate");
			case "vencimento" -> new Classified(RowKind.REDEMPTION, "Vencimento");
			default -> null;
		};
	}

	/** The fractional market adds an F to the code (PETR4F); it is the same paper. */
	private static String baseTicker(String code) {
		return FRACTIONAL.matcher(code).matches() ? code.substring(0, code.length() - 1) : code;
	}

	/** The paper of a product: "PETR4 - PETROLEO BRASILEIRO S/A" gives PETR4. Null for Tesouro, CDB and anything without a code. */
	public static String tickerOf(String product) {
		Matcher m = TICKER.matcher(product.toUpperCase(Locale.ROOT));
		return m.find() ? baseTicker(m.group(1)) : null;
	}

	/** "PETROLEO BRASILEIRO S/A" from "PETR4 - PETROLEO BRASILEIRO S/A"; the product itself when there is no code. */
	private static String productName(String product) {
		int at = product.indexOf(" - ");
		String name = (tickerOf(product) != null && at >= 0 ? product.substring(at + 3) : product).strip();
		return name.length() > MAX_NAME ? name.substring(0, MAX_NAME) : name;
	}

	private static FixedTerms.TreasuryGuess treasuryTerms(String name) {
		String n = normalize(name);
		if (n.contains("selic")) {
			return new FixedTerms.TreasuryGuess(new FixedTerms(IndexKind.SELIC, 1, null), null);
		}
		if (n.contains("prefixado")) {
			return new FixedTerms.TreasuryGuess(new FixedTerms(IndexKind.PREFIXED, 0, null), "Informe a taxa e o vencimento em Editar.");
		}
		return new FixedTerms.TreasuryGuess(new FixedTerms(IndexKind.IPCA, 0, null), "Informe a taxa acima do IPCA e o vencimento em Editar.");
	}

	/**
	 * The kind of asset of a product. The stored market list decides when it knows the code; otherwise, by the code and the
	 * name: 34, 35, 32, 33 and 39 are BDRs; 11 is a FII, an ETF or a unit of shares (by the words of the name); the rest are
	 * shares. Tesouro, CDB, LCI and LCA are renda fixa. Empty when nothing fits.
	 */
	public static Optional<AssetGuess> guessAsset(String product, Map<String, ListedAsset> list) {
		String symbol = tickerOf(product);
		if (symbol != null) {
			ListedAsset listed = list.get(symbol);
			// Some BDRs come in the list with the code as the name; the file has the real one.
			String name = listed != null && listed.name() != null && !listed.name().isEmpty() && !listed.name().toUpperCase(Locale.ROOT).equals(symbol)
				? listed.name() : productName(product);
			if (name.isEmpty()) {
				name = symbol;
			}
			if (listed != null) {
				return Optional.of(new AssetGuess(symbol, listed.assetClass(), symbol, name, null, null, true, null));
			}
			String upper = product.toUpperCase(Locale.ROOT);
			Matcher ending = ENDING.matcher(symbol);
			int digits = ending.find() ? Integer.parseInt(ending.group(1)) : 0;
			AssetClass guessed = List.of(32, 33, 34, 35, 39).contains(digits) ? AssetClass.BDR
				: digits == 11 ? (FII_WORDS.matcher(upper).find() ? AssetClass.FII : ETF_WORDS.matcher(upper).find() ? AssetClass.ETF : AssetClass.STOCK)
					: AssetClass.STOCK;
			boolean sure = guessed == AssetClass.BDR || (digits >= 3 && digits <= 8);
			return Optional.of(new AssetGuess(symbol, guessed, symbol, name, null, null, sure, sure ? null : "Tipo deduzido pelo código. Confira."));
		}
		String stripped = product.strip();
		String name = stripped.length() > MAX_NAME ? stripped.substring(0, MAX_NAME) : stripped;
		String n = normalize(name);
		Optional<Map.Entry<String, FixedProduct>> fixed = FIXED_PREFIXES.stream()
			.filter(p -> n.equals(p.getKey()) || n.startsWith(p.getKey() + " ") || n.startsWith(p.getKey() + "-")).findFirst();
		if (fixed.isEmpty()) {
			return Optional.empty();
		}
		FixedProduct fixedProduct = fixed.get().getValue();
		FixedTerms.TreasuryGuess guess = fixedProduct == FixedProduct.TREASURY ? treasuryTerms(name)
			: new FixedTerms.TreasuryGuess(new FixedTerms(IndexKind.CDI, 1, null), "Rendimento considerado 100% do CDI. Confira em Editar.");
		return Optional.of(new AssetGuess("fixed:" + n, AssetClass.FIXED, null, name, fixedProduct, guess.terms(), fixedProduct == FixedProduct.TREASURY, guess.note()));
	}

	// ---- import keys

	/** The source of a stored key; empty for keys of other imports. */
	public static Optional<ImportSource> sourceOfKey(String key) {
		if (key == null) {
			return Optional.empty();
		}
		String prefix = key.split(":", -1)[0];
		for (ImportSource source : ImportSource.values()) {
			if (source.prefix().equals(prefix)) {
				return Optional.of(source);
			}
		}
		return Optional.empty();
	}

	/**
	 * Key of each row: a hash of the row normalized, plus how many equal rows came before it in the same file. Two equal
	 * trades on the same day stay two; the same file imported twice, or two files of overlapping periods, give the same keys.
	 */
	public static List<String> rowKeys(List<RawRow> rows) {
		Map<String, Integer> seen = new HashMap<>();
		List<String> keys = new ArrayList<>();
		for (RawRow r : rows) {
			String text = String.join("|", r.source().code(), r.date().toString(), normalize(r.type()), r.direction().code(),
				normalize(r.product()), normalize(r.institution()), normalize(r.market()), number(r.quantity()),
				number(r.price()), r.totalCents() == null ? "" : r.totalCents().toString());
			int n = seen.merge(text, 1, Integer::sum) - 1;
			String hashed = text + "#" + n;
			keys.add(r.source().prefix() + ":" + Cyrb53.hash(hashed, 1) + Cyrb53.hash(hashed, 2));
		}
		return keys;
	}

	/** A number as JavaScript writes it in a template: 10 and not 10.0, 0.5 and not 5.0E-1; empty for null. */
	static String number(Double value) {
		if (value == null) {
			return "";
		}
		if (value == Math.rint(value) && Math.abs(value) < 1e21) {
			return new BigDecimal(value).toPlainString();
		}
		double abs = Math.abs(value);
		if (abs >= 1e-6 && abs < 1e21) {
			return new BigDecimal(Double.toString(value)).stripTrailingZeros().toPlainString();
		}
		// Exponent form of the tiny ones (1e-7); the quantities of an import never reach 1e21.
		return Double.toString(value).toLowerCase(Locale.ROOT).replace(".0e", "e");
	}

}
