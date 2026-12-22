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
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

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
			Group match = all.stream().filter(g -> !g.used && g.ticker.equals(ticker) && g.direction == row.direction()
				&& (g.institution.isEmpty() || institution.isEmpty() || g.institution.equals(institution))
				&& !g.date.isAfter(row.date()) && !g.date.isBefore(from) && same(g.quantity, row.quantity())).findFirst().orElse(null);
			if (match == null) {
				kept.add(item);
				continue;
			}
			match.used = true;
			replaced++;
		}
		return new Settled(kept, replaced);
	}

	/** Pairs the two sides of a transfer between institutions; what has no pair is told. */
	private static Map<String, PlannedNote> transferNotes(List<Item> items) {
		Map<String, PlannedNote> notes = new LinkedHashMap<>();
		List<Item> transfers = items.stream().filter(i -> classify(i.row()).kind() == RowKind.TRANSFER).toList();
		Set<String> paired = new HashSet<>();
		for (Item a : transfers) {
			if (paired.contains(a.key()) || a.row().direction() != Direction.IN) {
				continue;
			}
			Item b = transfers.stream().filter(t -> !paired.contains(t.key()) && t.row().direction() == Direction.OUT
				&& normalize(t.row().product()).equals(normalize(a.row().product())) && same(t.row().quantity(), a.row().quantity())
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

	private static Map<LocalDate, Double> sumByDateOf(List<ExistingMove> moves) {
		Map<LocalDate, Double> out = new LinkedHashMap<>();
		for (ExistingMove m : moves) {
			out.merge(m.date(), m.quantity() == null ? 0 : m.quantity(), Double::sum);
		}
		return out;
	}

	/** Why a new move is probably already in Plannu. */
	private static String duplicateOf(PlannedMove move, PlannedAsset asset, Set<String> imported, Map<String, Double> newTrades) {
		if (imported.contains(move.key)) {
			return "Já importado antes.";
		}
		if (move.kind == PlannedKind.ADJUST) {
			return null;
		}
		String kind = move.kind.name();
		if (asset.existing.stream().anyMatch(e -> e.kind().name().equals(kind) && e.date().equals(move.date) && same(e.quantity(), move.quantity)
			&& e.amountCents() == move.amountCents)) {
			return "Igual a um movimento que já está no Plannu.";
		}
		if (move.kind != PlannedKind.BUY && move.kind != PlannedKind.SELL) {
			return null;
		}
		if (move.source == ImportSource.TRADE) {
			// The trades of the day, together, against a stored Liquidação up to 7 days later.
			double total = newTrades.getOrDefault(kind.toLowerCase(Locale.ROOT) + "|" + move.date, move.quantity == null ? 0 : move.quantity);
			LocalDate until = move.date.plusDays(SETTLEMENT_DAYS);
			if (stored(asset, kind, ImportSource.MOVEMENT).stream().anyMatch(e -> !e.date().isBefore(move.date) && !e.date().isAfter(until) && same(e.quantity(), total))) {
				return "Já importado pela Movimentação.";
			}
		}
		else if (move.source == ImportSource.MOVEMENT && move.quantity != null) {
			LocalDate from = move.date.minusDays(SETTLEMENT_DAYS);
			for (Map.Entry<LocalDate, Double> day : sumByDateOf(stored(asset, kind, ImportSource.TRADE)).entrySet()) {
				if (!day.getKey().isBefore(from) && !day.getKey().isAfter(move.date) && same(day.getValue(), move.quantity)) {
					return "Já importado pela Negociação.";
				}
			}
		}
		return null;
	}

	private static List<ExistingMove> stored(PlannedAsset asset, String kind, ImportSource source) {
		return asset.existing.stream().filter(e -> e.kind().name().equals(kind)
			&& B3Rows.sourceOfKey(e.importKey()).filter(s -> s == source).isPresent()).toList();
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
			PlannedAsset asset = assetFor(row.product(), assets, ctx);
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
			for (PlannedMove m : asset.moves) {
				m.duplicate = duplicateOf(m, asset, ctx.imported(), newTrades);
			}
			// A split after trades already imported was applied then: their quantities were saved restated.
			for (PlannedMove m : asset.moves) {
				if (m.kind != PlannedKind.ADJUST || m.duplicate != null) {
					continue;
				}
				List<PlannedMove> before = asset.moves.stream()
					.filter(t -> (t.kind == PlannedKind.BUY || t.kind == PlannedKind.SELL) && !t.date.isAfter(m.date)).toList();
				if (!before.isEmpty() && before.stream().allMatch(t -> "Já importado antes.".equals(t.duplicate))) {
					m.duplicate = "Já considerado na importação anterior.";
				}
			}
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

	private static PlannedAsset assetFor(String product, Map<String, PlannedAsset> assets, Context ctx) {
		AssetGuess guess = B3Rows.guessAsset(product, ctx.list()).orElse(null);
		if (guess == null) {
			return null;
		}
		PlannedAsset asset = assets.get(guess.key());
		if (asset == null) {
			ExistingInvestment held = ctx.existing().stream().filter(e -> guess.symbol() != null ? guess.symbol().equals(e.symbol())
				: e.assetClass() == AssetClass.FIXED && normalize(e.name()).equals(normalize(guess.name()))).findFirst().orElse(null);
			asset = new PlannedAsset();
			asset.key = guess.key();
			asset.assetClass = held != null ? held.assetClass() : guess.assetClass();
			asset.symbol = guess.symbol();
			asset.name = held != null ? held.name() : guess.name();
			asset.product = guess.product();
			asset.terms = guess.terms();
			asset.note = held != null ? null : guess.note();
			asset.investmentId = held != null ? held.id() : null;
			asset.existing = held != null ? new ArrayList<>(held.moves()) : new ArrayList<>();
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
		Map<String, Double> quantities = new LinkedHashMap<>();
		Map<String, Boolean> closes = new LinkedHashMap<>();
		List<PlannedMove> accepted = new ArrayList<>();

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
				quantities.put(m.key, quoted ? m.quantity : null);
				accepted.add(m);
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
					for (PlannedMove a : accepted) {
						Double q = quantities.get(a.key);
						if (q != null) {
							quantities.put(a.key, Positions.roundQuantity(q * factor));
						}
					}
					held = Positions.roundQuantity(held + delta);
					factors.put(m.key, factor);
				}
			}
			else if (m.kind == PlannedKind.SELL) {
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
					quantities.put(m.key, q);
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
					quantities.put(m.key, null);
					closes.put(m.key, all);
				}
				accepted.add(m);
			}
			else {
				dividends += m.amountCents;
				quantities.put(m.key, null);
			}
		}

		List<AssetOutcome.Step> order = new ArrayList<>();
		for (PlannedMove m : chosen) {
			if (m.kind != PlannedKind.ADJUST && !problems.containsKey(m.key)) {
				order.add(new AssetOutcome.Step(m.key, quantities.get(m.key), closes.getOrDefault(m.key, false)));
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
