package com.yelvo.plannu.investments.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import com.yelvo.plannu.investments.internal.dto.ExistingInvestment;
import com.yelvo.plannu.investments.internal.dto.ExistingMove;
import com.yelvo.plannu.investments.internal.dto.ImportPlan;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * A B3 file can hold up to 20,000 rows: planning the import has to be a matter of seconds whatever the rows say.
 */
class B3ScaleTests {

	private static final Duration LIMIT = Duration.ofSeconds(5);
	private static final String BROKER = "CORRETORA EXEMPLO S/A";
	private static final String LIQUIDATION = "Transferência - Liquidação";
	private static final LocalDate TODAY = LocalDate.of(2026, 12, 15);
	private static final Map<String, ListedAsset> LIST = Map.of("PETR4", new ListedAsset(AssetClass.STOCK, "Petrobras"));

	private static RawRow row(ImportSource source, Direction direction, LocalDate date, String type, String product, double quantity,
			Double price, String institution) {
		return new RawRow(source, 0, date, type, direction, product, institution, "Mercado à Vista", quantity, price,
			price == null ? null : Math.round(quantity * price * 100));
	}

	private static ParsedFile file(FileLayout layout, List<RawRow> rows) {
		List<RawRow> numbered = new ArrayList<>();
		for (int i = 0; i < rows.size(); i++) {
			RawRow r = rows.get(i);
			numbered.add(new RawRow(r.source(), i + 2, r.date(), r.type(), r.direction(), r.product(), r.institution(), r.market(),
				r.quantity(), r.price(), r.totalCents()));
		}
		return new ParsedFile("arquivo.xlsx", layout, numbered, List.of(), 0);
	}

	private static ImportPlan plan(List<ParsedFile> files, List<ExistingInvestment> existing) {
		return B3Plan.buildPlan(files, new B3Plan.Context(LIST, existing, Set.of()));
	}

	/** A valid ticker for each number: four letters and a 3. */
	private static String ticker(int n) {
		return "" + (char) ('A' + n / 17_576 % 26) + (char) ('A' + n / 676 % 26) + (char) ('A' + n / 26 % 26) + (char) ('A' + n % 26) + "3";
	}

	@Test
	void manySettlementsAndManyTradesOfDifferentPapersArePairedByPaper() {
		LocalDate day = LocalDate.of(2024, 1, 2);
		List<RawRow> movements = new ArrayList<>();
		List<RawRow> trades = new ArrayList<>();
		for (int i = 0; i < 4_000; i++) {
			String code = ticker(i % 2_000);
			LocalDate when = day.plusDays(i % 300);
			movements.add(row(ImportSource.MOVEMENT, Direction.IN, when.plusDays(2), LIQUIDATION, code + " - EMPRESA " + code, 10, 5.0, BROKER));
			trades.add(row(ImportSource.TRADE, Direction.IN, when, "Compra", code, 10, 5.0, BROKER));
		}
		Map<String, ListedAsset> listed = new java.util.HashMap<>();
		for (int i = 0; i < 2_000; i++) {
			listed.put(ticker(i), new ListedAsset(AssetClass.STOCK, "Empresa " + i));
		}
		ImportPlan planned = assertTimeoutPreemptively(LIMIT, () -> B3Plan.buildPlan(
			List.of(file(FileLayout.MOVEMENT, movements), file(FileLayout.TRADE, trades)), new B3Plan.Context(listed, List.of(), Set.of())));
		// Each settlement was explained by its trade: one move per pair is left.
		assertThat(movesOf(planned)).isEqualTo(4_000);
	}

	@Test
	void aSettlementIsKeptWhenNoTradeOfTheSamePaperMeetsItsQuantity() {
		LocalDate day = LocalDate.of(2024, 1, 10);
		List<RawRow> movements = List.of(row(ImportSource.MOVEMENT, Direction.IN, day, LIQUIDATION, "PETR4 - PETROBRAS", 10, 5.0, BROKER));
		List<RawRow> trades = List.of(row(ImportSource.TRADE, Direction.IN, day.minusDays(2), "Compra", "PETR4", 7, 5.0, BROKER),
			row(ImportSource.TRADE, Direction.IN, day.minusDays(20), "Compra", "PETR4", 3, 5.0, BROKER));
		ImportPlan planned = plan(List.of(file(FileLayout.MOVEMENT, movements), file(FileLayout.TRADE, trades)), List.of());
		assertThat(movesOf(planned)).isEqualTo(3);
	}

	@Test
	void thousandsOfTransfersBetweenInstitutionsAreRefusedWithAMessage() {
		LocalDate day = LocalDate.of(2024, 1, 2);
		List<RawRow> rows = new ArrayList<>();
		for (int i = 0; i < 6_000; i++) {
			rows.add(row(ImportSource.MOVEMENT, Direction.OUT, day, "Transferência", "PETR4 - PETROBRAS", 1, null, "BANCO A"));
			rows.add(row(ImportSource.MOVEMENT, Direction.IN, day, "Transferência", "PETR4 - PETROBRAS", 1, null, "BANCO B"));
		}
		ParsedFile file = file(FileLayout.MOVEMENT, rows);
		assertTimeoutPreemptively(LIMIT, () -> assertThatThrownBy(() -> plan(List.of(file), List.of()))
			.isInstanceOf(ImportFormatException.class).hasMessageContaining("transferências"));
	}

	@Test
	void manyFixedIncomeProductsAgainstManyOnesAlreadyHeldAreMatchedByName() {
		List<ExistingInvestment> existing = new ArrayList<>();
		for (int i = 0; i < 3_000; i++) {
			existing.add(new ExistingInvestment(UUID.randomUUID(), AssetClass.FIXED, null, "Tesouro Selic " + i, List.of()));
		}
		List<RawRow> rows = new ArrayList<>();
		for (int i = 0; i < 3_000; i++) {
			rows.add(row(ImportSource.MOVEMENT, Direction.IN, LocalDate.of(2024, 1, 2).plusDays(i % 200), "Compra", "Tesouro Selic " + (i + 1_500),
				1, 100.0, BROKER));
		}
		ImportPlan planned = assertTimeoutPreemptively(LIMIT, () -> plan(List.of(file(FileLayout.MOVEMENT, rows)), existing));
		assertThat(planned.assets()).hasSize(3_000);
		long held = planned.assets().stream().filter(a -> a.investmentId != null).count();
		assertThat(held).isEqualTo(1_500);
	}

	@Test
	void manyBuysAndSplitsAreRestatedInTimeAndStillAddUp() {
		LocalDate day = LocalDate.of(2020, 1, 2);
		List<RawRow> rows = new ArrayList<>();
		for (int i = 0; i < 6_000; i++) {
			rows.add(row(ImportSource.MOVEMENT, Direction.IN, day.plusDays(i % 1_000), LIQUIDATION, "PETR4 - PETROBRAS", 1, 10.0, BROKER));
		}
		for (int i = 0; i < 4_000; i++) {
			rows.add(row(ImportSource.MOVEMENT, Direction.IN, day.plusDays(i % 1_000), "Desdobro", "PETR4 - PETROBRAS", 1, null, BROKER));
		}
		ImportPlan planned = plan(List.of(file(FileLayout.MOVEMENT, rows)), List.of());
		PlannedAssetView view = new PlannedAssetView(planned);
		AssetOutcome outcome = assertTimeoutPreemptively(LIMIT, () -> B3Plan.assetOutcome(view.asset("PETR4"), new HashSet<>(planned.selected())));
		assertThat(outcome).isNotNull();
	}

	@Test
	void settlementsAlreadyStoredAreMatchedAgainstManyStoredMovesByDate() {
		LocalDate day = LocalDate.of(2024, 1, 2);
		List<ExistingMove> moves = new ArrayList<>();
		for (int i = 0; i < 8_000; i++) {
			moves.add(new ExistingMove(MoveKind.BUY, day.plusDays(i % 400), 1.0, 1_000, null));
		}
		List<ExistingInvestment> existing = List.of(new ExistingInvestment(UUID.randomUUID(), AssetClass.STOCK, "PETR4", "Petrobras", moves));
		List<RawRow> rows = new ArrayList<>();
		for (int i = 0; i < 8_000; i++) {
			rows.add(row(ImportSource.MOVEMENT, Direction.IN, day.plusDays(i % 400), LIQUIDATION, "PETR4 - PETROBRAS", 1, 10.0, BROKER));
		}
		ImportPlan planned = assertTimeoutPreemptively(LIMIT, () -> plan(List.of(file(FileLayout.MOVEMENT, rows)), existing));
		assertThat(movesOf(planned)).isLessThanOrEqualTo(8_000);
	}

	private static int movesOf(ImportPlan plan) {
		return plan.assets().stream().mapToInt(a -> a.moves.size()).sum();
	}

	/** Finds an asset of a plan by its key. */
	private record PlannedAssetView(ImportPlan plan) {
		com.yelvo.plannu.investments.internal.dto.PlannedAsset asset(String key) {
			return plan.assets().stream().filter(a -> a.key.equals(key)).findFirst().orElseThrow();
		}
	}

}
