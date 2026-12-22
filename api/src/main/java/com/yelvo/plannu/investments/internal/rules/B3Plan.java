package com.yelvo.plannu.investments.internal.rules;

import static com.yelvo.plannu.investments.internal.rules.B3Rows.classify;
import static com.yelvo.plannu.investments.internal.rules.B3Rows.normalize;
import static com.yelvo.plannu.investments.internal.rules.B3Rows.tickerOf;

import com.yelvo.plannu.investments.internal.dto.ExistingInvestment;
import com.yelvo.plannu.investments.internal.dto.ExistingMove;
import com.yelvo.plannu.investments.internal.dto.ImportPlan;
import com.yelvo.plannu.investments.internal.dto.PlannedAsset;
import com.yelvo.plannu.investments.internal.dto.PlannedFile;
import com.yelvo.plannu.investments.internal.dto.PlannedKind;
import com.yelvo.plannu.investments.internal.dto.PlannedMove;
import com.yelvo.plannu.investments.internal.dto.PlannedNote;
import java.text.Collator;
import java.text.NumberFormat;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;

/**
 * From the rows of the files to what the import proposes: one asset per paper, with the moves Plannu can take, the
 * duplicates and the rows it cannot take, each with a reason. Port of web/src/domain/import/b3-plan.ts. Pure: the caller
 * gives what the database already has.
 *
 * <p>Movimentação and Negociação, when both come: a settled trade shows twice, as "Transferência - Liquidação" in the
 * Movimentação on the day it settled, and in the Negociação on the day it was traded, with its price. The Negociação
 * wins. A Liquidação is dropped when the trades of the same paper, side and institution (PETR4F counts as PETR4) add up
 * to its quantity on one day up to 7 days before it. A Liquidação with no such trades stays (a period the Negociação
 * does not cover). Across imports the same rule holds: a trade is a duplicate of a stored Liquidação, and the other way
 * round, when the quantities meet inside that window.
 */
public final class B3Plan {

	/** What the database already has. */
	public record Context(Map<String, ListedAsset> list, List<ExistingInvestment> existing, Set<String> imported) {
	}

	/** Quantities closer than this are equal. */
	private static final double EPS = 1e-6;
	/** Days between a trade and its settlement, at most. */
	private static final int SETTLEMENT_DAYS = 7;
	/** Days between the two sides of a transfer between institutions. */
	private static final int TRANSFER_DAYS = 5;
	/** A person has a few transfers between institutions; thousands in one file is not a statement, and pairing them is quadratic. */
	private static final int MAX_TRANSFERS = 2_000;
	private static final String LIQUIDATION = "transferencia - liquidacao";
	private static final DateTimeFormatter BR_DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
	private static final String SELL_SUGGESTION = "Envie a Movimentação desde a primeira compra (a B3 tem dados desde 2019) ou "
		+ "registre a compra antiga em Novo investimento antes de importar.";

	private static final Map<RowKind, String> NOTE_TEXT = Map.of(
		RowKind.RIGHTS, "Direitos de subscrição não entram na carteira. Se você subscreveu, as novas cotas aparecem em outra linha.",
		RowKind.UPDATE, "Atualização não importada: a B3 usa esse tipo para ajustes da custódia. Confira a quantidade depois.",
		RowKind.IGNORED, "Tipo de movimentação não importado.");

	private record Item(RawRow row, String key, int file) {
	}

	private B3Plan() {
	}

	private static String qty(double n) {
		NumberFormat format = NumberFormat.getNumberInstance(Locale.forLanguageTag("pt-BR"));
		format.setMaximumFractionDigits(8);
		format.setRoundingMode(RoundingMode.HALF_UP);
		return format.format(n);
	}

	public static String brDate(LocalDate date) {
		return BR_DATE.format(date);
	}

	private static boolean same(Double a, Double b) {
		return a == null || b == null ? a == null && b == null : Math.abs(a - b) < EPS;
	}

	private static int rank(String kind) {
		return switch (kind) {
			case "BUY" -> 0;
			case "ADJUST" -> 1;
			case "SELL" -> 2;
			case "DIVIDEND" -> 3;
			default -> 4;
		};
	}

	// ---- liquidations and transfers

	private static final class Group {
		final String ticker;
		final Direction direction;
		final String institution;
		final LocalDate date;
		double quantity;
		boolean used;

		Group(String ticker, Direction direction, String institution, LocalDate date) {
			this.ticker = ticker;
			this.direction = direction;
			this.institution = institution;
			this.date = date;
		}
	}

	private record Settled(List<Item> kept, int replaced) {
	}

	/** Drops the Liquidações that the trades of the Negociação already cover. */
	private static Settled dropSettled(List<Item> items) {
		List<Item> trades = items.stream().filter(i -> i.row().source() == ImportSource.TRADE).toList();
		if (trades.isEmpty()) {
			return new Settled(items, 0);
		}
		Map<String, Group> groups = new LinkedHashMap<>();
		for (Item item : trades) {
			RawRow row = item.row();
			String ticker = tickerOf(row.product());
			if (ticker == null || classify(row).kind() == RowKind.IGNORED) {
				continue;
			}
			String id = String.join("|", ticker, row.direction().code(), normalize(row.institution()), row.date().toString());
			Group g = groups.computeIfAbsent(id, k -> new Group(ticker, row.direction(), normalize(row.institution()), row.date()));
			g.quantity += row.quantity() == null ? 0 : row.quantity();
		}
		List<Group> all = new ArrayList<>(groups.values());
		all.sort(Comparator.comparing((Group g) -> g.date).reversed());
		// A Liquidação only looks at the groups of its own paper and side, newest first: the list is already in that order.
		Map<String, List<Group>> byPaper = new HashMap<>();
		for (Group g : all) {
			byPaper.computeIfAbsent(g.ticker + "|" + g.direction, k -> new ArrayList<>()).add(g);
		}
		int replaced = 0;
		List<Item> kept = new ArrayList<>();
		for (Item item : items) {
			RawRow row = item.row();
			if (row.source() != ImportSource.MOVEMENT || !normalize(row.type()).equals(LIQUIDATION)) {
				kept.add(item);
				continue;
			}
			String ticker = tickerOf(row.product());
			String institution = normalize(row.institution());
			LocalDate from = row.date().minusDays(SETTLEMENT_DAYS);
			Group match = null;
			List<Group> candidates = byPaper.getOrDefault(ticker + "|" + row.direction(), List.of());
			// Groups newer than the Liquidação are skipped by halving; the ones older than a week end the search.
			for (int i = firstNotAfter(candidates, row.date()); i < candidates.size() && !candidates.get(i).date.isBefore(from); i++) {
				Group g = candidates.get(i);
				if (!g.used && (g.institution.isEmpty() || institution.isEmpty() || g.institution.equals(institution)) && same(g.quantity, row.quantity())) {
					match = g;
					break;
				}
			}
			if (match == null) {
				kept.add(item);
				continue;
			}
			match.used = true;
			replaced++;
		}
		return new Settled(kept, replaced);
	}

	/** The index of the first group dated on or before {@code day}, in a list from the newest to the oldest. */
	private static int firstNotAfter(List<Group> newestFirst, LocalDate day) {
		int low = 0;
		int high = newestFirst.size();
		while (low < high) {
			int middle = (low + high) >>> 1;
			if (newestFirst.get(middle).date.isAfter(day)) {
				low = middle + 1;
			}
			else {
				high = middle;
			}
		}
		return low;
	}

	/** Pairs the two sides of a transfer between institutions; what has no pair is told. */
	private static Map<String, PlannedNote> transferNotes(List<Item> items) {
		Map<String, PlannedNote> notes = new LinkedHashMap<>();
		List<Item> transfers = items.stream().filter(i -> classify(i.row()).kind() == RowKind.TRANSFER).toList();
		if (transfers.size() > MAX_TRANSFERS) {
			throw new ImportFormatException("Os arquivos têm mais de " + MAX_TRANSFERS + " transferências entre instituições. "
				+ "Baixe um período menor.");
		}
		// Each paper is normalized once, and a transfer in only looks at the transfers out of the same paper.
		Map<String, List<Item>> outByProduct = new HashMap<>();
		for (Item t : transfers) {
			if (t.row().direction() == Direction.OUT) {
				outByProduct.computeIfAbsent(normalize(t.row().product()), k -> new ArrayList<>()).add(t);
			}
		}
		Set<String> paired = new HashSet<>();
		for (Item a : transfers) {
			if (paired.contains(a.key()) || a.row().direction() != Direction.IN) {
				continue;
			}
			Item b = outByProduct.getOrDefault(normalize(a.row().product()), List.of()).stream()
				.filter(t -> !paired.contains(t.key()) && same(t.row().quantity(), a.row().quantity())
					&& Math.abs(ChronoUnit.DAYS.between(a.row().date(), t.row().date())) <= TRANSFER_DAYS).findFirst().orElse(null);
			if (b == null) {
				continue;
			}
			paired.add(a.key());
			paired.add(b.key());
		}
		for (Item t : transfers) {
			RawRow row = t.row();
			String ticker = tickerOf(row.product());
			String what = qty(row.quantity() == null ? 0 : row.quantity()) + " " + (ticker != null ? ticker : row.product());
			String text;
			boolean warn = true;
			if (paired.contains(t.key())) {
				text = "Transferência entre instituições: a quantidade e o custo continuam os mesmos.";
				warn = false;
			}
			else if (row.direction() == Direction.IN) {
				text = "Chegaram " + what + " de outra instituição em " + brDate(row.date()) + ", sem o custo da compra. "
					+ "Registre a compra em Novo investimento com o preço médio da instituição de origem.";
			}
			else {
				text = "Saíram " + what + " para outra instituição em " + brDate(row.date()) + ". Nada foi registrado; "
					+ "se a outra instituição não está no arquivo, registre a venda à mão.";
			}
			notes.put(t.key(), new PlannedNote(t.file(), row.line(), row.date(), "Transferência", text, warn));
		}
		return notes;
	}

	/** The money of a row: its value, or quantity times price. */
	private static Long amountOf(RawRow row) {
		if (row.totalCents() != null) {
			return row.totalCents();
		}
		return row.quantity() != null && row.price() != null ? Math.round(row.quantity() * row.price() * 100) : null;
	}

	private static Map<String, Double> sumByDate(List<PlannedMove> moves, boolean byKind) {
		Map<String, Double> out = new LinkedHashMap<>();
		for (PlannedMove m : moves) {
			out.merge(byKind ? m.kind.name().toLowerCase(Locale.ROOT) + "|" + m.date : m.date.toString(), m.quantity == null ? 0 : m.quantity, Double::sum);
		}
		return out;
	}

	/**
	 * What an asset already has, laid out once so that each new move asks for what it needs (the same kind on the same day,
	 * the stored Liquidações of a week, the stored trades of the days before) instead of reading every stored move again.
	 */
	private static final class Stored {

		private final Map<String, List<ExistingMove>> sameDay = new HashMap<>();
		private final Map<String, TreeMap<LocalDate, List<ExistingMove>>> settlements = new HashMap<>();
		private final Map<String, TreeMap<LocalDate, Double>> tradeTotals = new HashMap<>();

		Stored(List<ExistingMove> existing) {
			for (ExistingMove e : existing) {
				String kind = e.kind().name();
				sameDay.computeIfAbsent(kind + "|" + e.date(), k -> new ArrayList<>()).add(e);
				Optional<ImportSource> source = B3Rows.sourceOfKey(e.importKey());
				if (source.isPresent() && source.get() == ImportSource.MOVEMENT) {
					settlements.computeIfAbsent(kind, k -> new TreeMap<>()).computeIfAbsent(e.date(), k -> new ArrayList<>()).add(e);
				}
				else if (source.isPresent() && source.get() == ImportSource.TRADE) {
					tradeTotals.computeIfAbsent(kind, k -> new TreeMap<>()).merge(e.date(), e.quantity() == null ? 0 : e.quantity(), Double::sum);
				}
			}
		}

		boolean hasEqual(PlannedMove move) {
			return sameDay.getOrDefault(move.kind.name() + "|" + move.date, List.of()).stream()
				.anyMatch(e -> same(e.quantity(), move.quantity) && e.amountCents() == move.amountCents);
		}

		/** A stored Liquidação of the same side, from the day of the trade up to {@code until}, with this quantity. */
		boolean settledBetween(String kind, LocalDate from, LocalDate until, double quantity) {
			TreeMap<LocalDate, List<ExistingMove>> days = settlements.get(kind);
			return days != null && days.subMap(from, true, until, true).values().stream()
				.anyMatch(list -> list.stream().anyMatch(e -> same(e.quantity(), quantity)));
		}

		/** The stored trades of one day (or more) add up to this quantity on some day between the two. */
		boolean tradedBetween(String kind, LocalDate from, LocalDate until, double quantity) {
			TreeMap<LocalDate, Double> days = tradeTotals.get(kind);
			return days != null && days.subMap(from, true, until, true).values().stream().anyMatch(total -> same(total, quantity));
		}

	}

	/** Why a new move is probably already in Plannu. */
	private static String duplicateOf(PlannedMove move, Stored stored, Set<String> imported, Map<String, Double> newTrades) {
		if (imported.contains(move.key)) {
			return "Já importado antes.";
		}
		if (move.kind == PlannedKind.ADJUST) {
			return null;
		}
		if (stored.hasEqual(move)) {
			return "Igual a um movimento que já está no Plannu.";
		}
		if (move.kind != PlannedKind.BUY && move.kind != PlannedKind.SELL) {
			return null;
		}
		String kind = move.kind.name();
		if (move.source == ImportSource.TRADE) {
			// The trades of the day, together, against a stored Liquidação up to 7 days later.
			double total = newTrades.getOrDefault(kind.toLowerCase(Locale.ROOT) + "|" + move.date, move.quantity == null ? 0 : move.quantity);
			if (stored.settledBetween(kind, move.date, move.date.plusDays(SETTLEMENT_DAYS), total)) {
				return "Já importado pela Movimentação.";
			}
		}
		else if (move.source == ImportSource.MOVEMENT && move.quantity != null
			&& stored.tradedBetween(kind, move.date.minusDays(SETTLEMENT_DAYS), move.date, move.quantity)) {
			return "Já importado pela Negociação.";
		}
		return null;
	}

	// ---- the plan

	/** What the files propose, before anything is saved. */
	public static ImportPlan buildPlan(List<ParsedFile> files, Context ctx) {
		List<String> warnings = new ArrayList<>();
		List<Item> items = new ArrayList<>();
		Set<String> seen = new HashSet<>();
		int repeated = 0;
		for (int file = 0; file < files.size(); file++) {
			ParsedFile f = files.get(file);
			if (f.layout() == FileLayout.POSITION) {
				continue;
			}
			List<String> keys = B3Rows.rowKeys(f.rows());
			for (int i = 0; i < f.rows().size(); i++) {
				if (!seen.add(keys.get(i))) {
					repeated++;
					continue;
				}
				items.add(new Item(f.rows().get(i), keys.get(i), file));
			}
		}
		Settled settled = dropSettled(items);
		items = settled.kept();
		Map<String, PlannedNote> transfers = transferNotes(items);

		Map<String, PlannedAsset> assets = new LinkedHashMap<>();
		Held held = new Held(ctx.existing());
		List<PlannedNote> others = new ArrayList<>();
		Set<String> institutions = new LinkedHashSet<>();
		for (Item item : items) {
			String institution = item.row().institution().strip();
			if (!institution.isEmpty()) {
				institutions.add(institution);
			}
		}

		for (Item item : items) {
			RawRow row = item.row();
			String key = item.key();
			int file = item.file();
			Classified classified = classify(row);
			RowKind kind = classified.kind();
			String label = classified.label();
			// Rights have a code of their own (PETR12) and never become an asset.
			if (kind == RowKind.RIGHTS) {
				others.add(new PlannedNote(file, row.line(), row.date(), label, row.product() + ": " + NOTE_TEXT.get(RowKind.RIGHTS), false));
				continue;
			}
			PlannedAsset asset = assetFor(row.product(), assets, ctx, held);
			if (asset == null) {
				// Options and futures have codes of their own; they are not unknown, they just do not go in.
				others.add(row.source() == ImportSource.TRADE && kind == RowKind.IGNORED
					? new PlannedNote(file, row.line(), row.date(), label, row.product() + ": opções, termo e futuro não entram na carteira.", false)
					: new PlannedNote(file, row.line(), row.date(), label, "Produto não reconhecido: " + row.product() + ".", true));
				continue;
			}
			boolean quoted = asset.assetClass.quoted();
			PlannedNote transfer = transfers.get(key);
			if (transfer != null) {
				asset.notes.add(transfer);
			}
			else if (kind == RowKind.BUY || kind == RowKind.SELL || kind == RowKind.REDEMPTION) {
				Long amount = amountOf(row);
				if (amount == null || amount == 0) {
					asset.notes.add(new PlannedNote(file, row.line(), row.date(), label,
						normalize(row.type()).equals(LIQUIDATION) ? "Linha sem valor. Envie também o arquivo de Negociação, que tem o preço." : "Linha sem valor.", true));
				}
				else if (quoted && (row.quantity() == null || row.quantity() == 0)) {
					asset.notes.add(new PlannedNote(file, row.line(), row.date(), label, "Linha sem quantidade.", true));
				}
				else {
					asset.moves.add(new PlannedMove(key, kind == RowKind.BUY ? PlannedKind.BUY : PlannedKind.SELL, label, row.date(),
						row.quantity(), row.price(), amount, row.source(), file, row.line(), label.equals("Vencimento")));
				}
			}
			else if (kind == RowKind.INCOME || kind == RowKind.FRACTION_SALE) {
				Long amount = amountOf(row);
				if (amount == null || amount == 0) {
					asset.notes.add(new PlannedNote(file, row.line(), row.date(), label, "Provento sem valor.", true));
				}
				else {
					asset.moves.add(new PlannedMove(key, PlannedKind.DIVIDEND, label, row.date(), null, row.price(), amount, row.source(),
						file, row.line(), false));
				}
			}
			else if (kind == RowKind.ADJUST) {
				if (!quoted || row.quantity() == null || row.quantity() == 0) {
					asset.notes.add(new PlannedNote(file, row.line(), row.date(), label, "Ajuste de quantidade não importado.", true));
				}
				else {
					asset.moves.add(new PlannedMove(key, PlannedKind.ADJUST, label, row.date(),
						row.direction() == Direction.IN ? row.quantity() : -row.quantity(), row.price(), 0, row.source(), file, row.line(), false));
				}
			}
			else {
				boolean market = row.source() == ImportSource.TRADE;
				String text = market ? "Opções, termo e futuro não entram na carteira."
					: NOTE_TEXT.getOrDefault(kind, NOTE_TEXT.get(RowKind.IGNORED));
				asset.notes.add(new PlannedNote(file, row.line(), row.date(), label, text, kind == RowKind.IGNORED && !market));
			}
		}

		// What the Posição says, to check the result.
		for (ParsedFile f : files) {
			if (f.layout() != FileLayout.POSITION) {
				continue;
			}
			for (PositionRow p : f.positions()) {
				AssetGuess guess = B3Rows.guessAsset(p.product(), ctx.list()).orElse(null);
				PlannedAsset asset = guess == null ? null : assets.get(guess.key());
				if (asset != null) {
					asset.b3Quantity = Positions.roundQuantity((asset.b3Quantity == null ? 0 : asset.b3Quantity) + p.quantity());
				}
			}
		}

		List<String> selected = new ArrayList<>();
		for (PlannedAsset asset : assets.values()) {
			asset.moves.sort(B3Plan::byDate);
			Map<String, Double> newTrades = sumByDate(asset.moves.stream().filter(m -> m.source == ImportSource.TRADE).toList(), true);
			Stored stored = new Stored(asset.existing);
			for (PlannedMove m : asset.moves) {
				m.duplicate = duplicateOf(m, stored, ctx.imported(), newTrades);
			}
			considerSplitsApplied(asset);
			selected.addAll(firstSelection(asset));
		}

		if (items.isEmpty() && files.stream().anyMatch(f -> f.layout() == FileLayout.POSITION)) {
			warnings.add("A Posição serve só para conferir. Envie também a Movimentação para importar.");
		}
		if (institutions.size() > 1) {
			warnings.add("Os arquivos têm mais de uma instituição (" + String.join(", ", institutions)
				+ "). Tudo vai para a conta escolhida; para separar, filtre por instituição no site da B3.");
		}
		if (settled.replaced() > 0) {
			warnings.add((settled.replaced() == 1 ? "1 liquidação da Movimentação foi trocada" : settled.replaced() + " liquidações da Movimentação foram trocadas")
				+ " pelas negociações, que têm a data e o preço de cada compra. Nada conta duas vezes.");
		}
		if (repeated > 0) {
			warnings.add((repeated == 1 ? "1 linha aparece" : repeated + " linhas aparecem") + " em mais de um arquivo e "
				+ (repeated == 1 ? "entra" : "entram") + " uma vez só.");
		}

		// Assets with something to bring first, then the ones that only have notes.
		Collator collator = Collator.getInstance(Locale.forLanguageTag("pt-BR"));
		List<PlannedAsset> list = new ArrayList<>(assets.values().stream().filter(a -> !a.moves.isEmpty() || !a.notes.isEmpty()).toList());
		list.sort(Comparator.comparing((PlannedAsset a) -> a.moves.isEmpty())
			.thenComparing(a -> a.symbol != null ? a.symbol : a.name, collator));
		return new ImportPlan(files.stream().map(f -> new PlannedFile(f.name(), f.layout(), f.rows().size() + f.positions().size(), f.skipped())).toList(),
			list, others, warnings, selected);
	}

	/** What the account holds, found by paper or by the name of a fixed income product without asking each time. */
	private static final class Held {

		private final Map<String, ExistingInvestment> bySymbol = new HashMap<>();
		private final Map<String, ExistingInvestment> byFixedName = new HashMap<>();

		Held(List<ExistingInvestment> existing) {
			// The first of each, as a search down the list would find it; every name is normalized once.
			for (ExistingInvestment e : existing) {
				if (e.symbol() != null) {
					bySymbol.putIfAbsent(e.symbol(), e);
				}
				if (e.assetClass() == AssetClass.FIXED) {
					byFixedName.putIfAbsent(normalize(e.name()), e);
				}
			}
		}

		ExistingInvestment of(AssetGuess guess) {
			return guess.symbol() != null ? bySymbol.get(guess.symbol()) : byFixedName.get(normalize(guess.name()));
		}

	}

	private static PlannedAsset assetFor(String product, Map<String, PlannedAsset> assets, Context ctx, Held held) {
		AssetGuess guess = B3Rows.guessAsset(product, ctx.list()).orElse(null);
		if (guess == null) {
			return null;
		}
		PlannedAsset asset = assets.get(guess.key());
		if (asset == null) {
			ExistingInvestment existing = held.of(guess);
			asset = new PlannedAsset();
			asset.key = guess.key();
			asset.assetClass = existing != null ? existing.assetClass() : guess.assetClass();
			asset.symbol = guess.symbol();
			asset.name = existing != null ? existing.name() : guess.name();
			asset.product = guess.product();
			asset.terms = guess.terms();
			asset.note = existing != null ? null : guess.note();
			asset.investmentId = existing != null ? existing.id() : null;
			asset.existing = existing != null ? new ArrayList<>(existing.moves()) : new ArrayList<>();
			assets.put(guess.key(), asset);
		}
		return asset;
	}

	private static int byDate(PlannedMove a, PlannedMove b) {
		int byDay = a.date.compareTo(b.date);
		if (byDay != 0) {
			return byDay;
		}
		int byRank = Integer.compare(rank(a.kind.name()), rank(b.kind.name()));
		if (byRank != 0) {
			return byRank;
		}
		return a.file != b.file ? Integer.compare(a.file, b.file) : Integer.compare(a.line, b.line);
	}

	/**
	 * A split after trades already imported was applied then: their quantities were saved restated. The moves are in date
	 * order, so the trades up to a split are a prefix and are counted once, not once for each split.
	 */
	private static void considerSplitsApplied(PlannedAsset asset) {
		List<PlannedMove> moves = asset.moves;
		int[] trades = new int[moves.size() + 1];
		int[] notImported = new int[moves.size() + 1];
		for (int i = 0; i < moves.size(); i++) {
			PlannedMove t = moves.get(i);
			boolean trade = t.kind == PlannedKind.BUY || t.kind == PlannedKind.SELL;
			trades[i + 1] = trades[i] + (trade ? 1 : 0);
			notImported[i + 1] = notImported[i] + (trade && !"Já importado antes.".equals(t.duplicate) ? 1 : 0);
		}
		int upTo = 0;
		for (PlannedMove m : moves) {
			if (m.kind != PlannedKind.ADJUST || m.duplicate != null) {
				continue;
			}
			// Every move dated on or before the split (several can share its day).
			while (upTo < moves.size() && !moves.get(upTo).date.isAfter(m.date)) {
				upTo++;
			}
			if (trades[upTo] > 0 && notImported[upTo] == 0) {
				m.duplicate = "Já considerado na importação anterior.";
			}
		}
	}

	/** Everything new, less what cannot go in; each row left out keeps its reason in {@code blocked}. */
	private static List<String> firstSelection(PlannedAsset asset) {
		Set<String> chosen = new LinkedHashSet<>();
		asset.moves.stream().filter(m -> m.duplicate == null).forEach(m -> chosen.add(m.key));
		for (int round = 0; round <= asset.moves.size(); round++) {
			Map<String, String> problems = assetOutcome(asset, chosen).problems();
			if (problems.isEmpty()) {
				break;
			}
			for (Map.Entry<String, String> problem : problems.entrySet()) {
				chosen.remove(problem.getKey());
				asset.blocked.putIfAbsent(problem.getKey(), problem.getValue());
			}
		}
		return new ArrayList<>(chosen);
	}

	/** The quantity of a move that was taken, null when it has none. */
	private static final class Quantity {
		Double value;

		Quantity(Double value) {
			this.value = value;
		}
	}

	private record Event(LocalDate at, ExistingMove existing, PlannedMove move, int rank) {
	}

	/**
	 * The result of an asset with the rows chosen, in the order they will be saved. Splits and bonuses have no move of their
	 * own: the quantities of the rows before them are multiplied, so the cost stays and the quantity matches the B3. That is
	 * only possible when every move before them comes from this import.
	 */
	public static AssetOutcome assetOutcome(PlannedAsset asset, Set<String> selected) {
		boolean quoted = asset.assetClass.quoted();
		List<PlannedMove> chosen = asset.moves.stream().filter(m -> selected.contains(m.key)).toList();
		Map<String, String> problems = new LinkedHashMap<>();
		Map<String, Double> factors = new LinkedHashMap<>();
		String name = asset.symbol != null ? asset.symbol : asset.name;
		if (asset.investmentId == null && !chosen.isEmpty() && chosen.stream().noneMatch(m -> m.kind == PlannedKind.BUY)) {
			for (PlannedMove m : chosen) {
				problems.put(m.key, "Sem compra de " + name + " no arquivo: o Plannu precisa de uma compra para criar o investimento.");
			}
			return new AssetOutcome(0, 0, null, 0, 0, List.of(), factors, problems);
		}
		LocalDate lastExistingSell = null;
		LocalDate firstExistingTrade = null;
		for (ExistingMove e : asset.existing) {
			if (e.kind() == MoveKind.SELL && (lastExistingSell == null || e.date().isAfter(lastExistingSell))) {
				lastExistingSell = e.date();
			}
			if ((e.kind() == MoveKind.BUY || e.kind() == MoveKind.SELL) && (firstExistingTrade == null || e.date().isBefore(firstExistingTrade))) {
				firstExistingTrade = e.date();
			}
		}

		List<Event> events = new ArrayList<>();
		asset.existing.forEach(e -> events.add(new Event(e.date(), e, null, -1)));
		chosen.forEach(m -> events.add(new Event(m.date, null, m, rank(m.kind.name()))));
		events.sort((a, b) -> {
			int byDay = a.at().compareTo(b.at());
			if (byDay != 0) {
				return byDay;
			}
			int byRank = Integer.compare(a.rank(), b.rank());
			if (byRank != 0) {
				return byRank;
			}
			if (a.move() != null && b.move() != null) {
				return a.move().file != b.move().file ? Integer.compare(a.move().file, b.move().file) : Integer.compare(a.move().line, b.move().line);
			}
			return 0;
		});

		double held = 0;
		long cost = 0;
		long dividends = 0;
		Map<String, Quantity> quantities = new LinkedHashMap<>();
		Map<String, Boolean> closes = new LinkedHashMap<>();
		// The quantities of the trades taken so far: a split restates all of them, so they are held where the loop can reach them.
		List<Quantity> accepted = new ArrayList<>();

		for (Event event : events) {
			ExistingMove e = event.existing();
			PlannedMove m = event.move();
			if (e != null) {
				if (e.kind() == MoveKind.BUY) {
					held = Positions.roundQuantity(held + (e.quantity() == null ? 0 : e.quantity()));
					cost += e.amountCents();
				}
				else if (e.kind() == MoveKind.SELL) {
					double share = held > 0 && e.quantity() != null && e.quantity() != 0 ? Math.min(1, e.quantity() / held) : 1;
					held = Positions.roundQuantity(Math.max(0, held - (e.quantity() == null ? held : e.quantity())));
					cost = share >= 1 ? 0 : Math.round(cost * (1 - share));
				}
				continue;
			}
			if ((m.kind == PlannedKind.BUY || m.kind == PlannedKind.SELL) && lastExistingSell != null && m.date.isBefore(lastExistingSell)) {
				problems.put(m.key, "Já existe uma venda de " + name + " em " + brDate(lastExistingSell) + " no Plannu. Compras e vendas anteriores a ela não entram.");
				continue;
			}
			if (m.kind == PlannedKind.BUY) {
				held = Positions.roundQuantity(held + (m.quantity == null ? 0 : m.quantity));
				cost += m.amountCents;
				Quantity bought = new Quantity(quoted ? m.quantity : null);
				quantities.put(m.key, bought);
				accepted.add(bought);
			}
			else if (m.kind == PlannedKind.ADJUST) {
				double delta = m.quantity == null ? 0 : m.quantity;
				if (firstExistingTrade != null && !firstExistingTrade.isAfter(m.date)) {
					problems.put(m.key, "Há compras de " + name + " registradas no Plannu antes de " + brDate(m.date) + ". Ajuste essa quantidade à mão.");
				}
				else if (held <= 0 || held + delta <= 0) {
					problems.put(m.key, "Não havia " + name + " antes de " + brDate(m.date) + " para ajustar.");
				}
				else {
					double factor = (held + delta) / held;
					for (Quantity a : accepted) {
						if (a.value != null) {
							a.value = Positions.roundQuantity(a.value * factor);
						}
					}
					held = Positions.roundQuantity(held + delta);
					factors.put(m.key, factor);
				}
			}
			else if (m.kind == PlannedKind.SELL) {
				Quantity sold;
				if (quoted) {
					double q = m.quantity == null ? 0 : m.quantity;
					if (held <= EPS || q > held + EPS) {
						problems.put(m.key, "Venda de " + qty(q) + " " + name + " em " + brDate(m.date) + " sem compra anterior"
							+ (held > EPS ? " suficiente (havia " + qty(held) + ")" : "") + " no arquivo. " + SELL_SUGGESTION);
						continue;
					}
					boolean all = Math.abs(held - q) < EPS;
					cost = all ? 0 : Math.round(cost * (1 - q / held));
					held = all ? 0 : Positions.roundQuantity(held - q);
					sold = new Quantity(q);
					closes.put(m.key, all);
				}
				else {
					if (cost <= 0) {
						problems.put(m.key, "Resgate de " + name + " em " + brDate(m.date) + " sem aplicação anterior no arquivo. " + SELL_SUGGESTION);
						continue;
					}
					boolean all = m.ends || (m.quantity != null && held > 0 ? m.quantity >= held - EPS : m.amountCents >= cost);
					double share = all ? 1 : m.quantity != null && held > 0 ? m.quantity / held : Math.min(1, (double) m.amountCents / cost);
					cost = all ? 0 : Math.round(cost * (1 - share));
					held = all ? 0 : Positions.roundQuantity(Math.max(0, held - (m.quantity == null ? 0 : m.quantity)));
					sold = new Quantity(null);
					closes.put(m.key, all);
				}
				quantities.put(m.key, sold);
				accepted.add(sold);
			}
			else {
				dividends += m.amountCents;
				quantities.put(m.key, new Quantity(null));
			}
		}

		List<AssetOutcome.Step> order = new ArrayList<>();
		for (PlannedMove m : chosen) {
			if (m.kind != PlannedKind.ADJUST && !problems.containsKey(m.key)) {
				order.add(new AssetOutcome.Step(m.key, quantities.get(m.key).value, closes.getOrDefault(m.key, false)));
			}
		}
		return new AssetOutcome(quoted ? held : 0, cost, quoted && held > EPS ? cost / 100.0 / held : null, dividends, order.size(),
			order, factors, problems);
	}

	/** Warnings of an asset, for the preview: notes worth one and the rows left out at first. */
	public static List<String> assetWarnings(PlannedAsset asset) {
		Set<String> out = new LinkedHashSet<>();
		asset.notes.stream().filter(PlannedNote::warn).forEach(n -> out.add(n.text()));
		out.addAll(asset.blocked.values());
		return new ArrayList<>(out);
	}

}
