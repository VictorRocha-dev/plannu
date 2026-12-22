package com.yelvo.plannu.investments.internal.services;

import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.accounts.AccountRef;
import com.yelvo.plannu.investments.InvestmentPostings;
import com.yelvo.plannu.investments.internal.dto.ExistingInvestment;
import com.yelvo.plannu.investments.internal.dto.ExistingMove;
import com.yelvo.plannu.investments.internal.dto.ImportPlan;
import com.yelvo.plannu.investments.internal.dto.ImportResult;
import com.yelvo.plannu.investments.internal.dto.MoneySide;
import com.yelvo.plannu.investments.internal.dto.PlannedAsset;
import com.yelvo.plannu.investments.internal.dto.PlannedMove;
import com.yelvo.plannu.investments.internal.dto.UndoResult;
import com.yelvo.plannu.investments.internal.entities.ImportOrigin;
import com.yelvo.plannu.investments.internal.entities.Investment;
import com.yelvo.plannu.investments.internal.entities.InvestmentImport;
import com.yelvo.plannu.investments.internal.entities.InvestmentMove;
import com.yelvo.plannu.investments.internal.repositories.InvestmentAccountRepository;
import com.yelvo.plannu.investments.internal.repositories.InvestmentImportRepository;
import com.yelvo.plannu.investments.internal.repositories.InvestmentMoveRepository;
import com.yelvo.plannu.investments.internal.repositories.InvestmentRepository;
import com.yelvo.plannu.investments.internal.rules.AssetClass;
import com.yelvo.plannu.investments.internal.rules.AssetOutcome;
import com.yelvo.plannu.investments.internal.rules.B3Plan;
import com.yelvo.plannu.investments.internal.rules.B3Rows;
import com.yelvo.plannu.investments.internal.rules.B3Wire;
import com.yelvo.plannu.investments.internal.rules.FileLayout;
import com.yelvo.plannu.investments.internal.rules.ImportFormatException;
import com.yelvo.plannu.investments.internal.rules.ListedAsset;
import com.yelvo.plannu.investments.internal.rules.MoveKind;
import com.yelvo.plannu.investments.internal.rules.ParsedFile;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.MarketData;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * Investments brought from the B3 "Área do Investidor" (or a plain CSV of moves): a preview of what the files propose,
 * the import of what was chosen as one batch, and the undo of a batch. Port of web/src/server/import/b3.ts. Every move goes
 * through {@link InvestmentService}, so the rules of a typed move hold: sells keep their cost, nothing is traded before a
 * later sell, nothing is sold that was not there. Buys are "Já investido" (side BEFORE), so the past brings no transfers
 * into the transactions, only the adjustment that the investment account had that money. Sells and proventos stay in the
 * investment account (side HERE). The files are untrusted: they pass through {@link B3Wire}, which caps and checks them.
 */
@Service
@Transactional
public class B3ImportService {

	private static final int KEY_CHUNK = 500;
	private static final int MAX_KEY = 64;

	private final InvestmentRepository investments;
	private final InvestmentMoveRepository moves;
	private final InvestmentAccountRepository investmentAccounts;
	private final InvestmentImportRepository imports;
	private final AccountDirectory directory;
	private final InvestmentService service;
	private final InvestmentPostings postings;
	private final MarketData market;
	private final Clock clock;

	B3ImportService(InvestmentRepository investments, InvestmentMoveRepository moves, InvestmentAccountRepository investmentAccounts,
			InvestmentImportRepository imports, AccountDirectory directory, InvestmentService service, InvestmentPostings postings,
			MarketData market, Clock clock) {
		this.investments = investments;
		this.moves = moves;
		this.investmentAccounts = investmentAccounts;
		this.imports = imports;
		this.directory = directory;
		this.service = service;
		this.postings = postings;
		this.market = market;
		this.clock = clock;
	}

	private void checkAccount(UUID accountId) {
		if (accountId == null || !investmentAccounts.existsByAccountId(accountId)
			|| directory.accounts(List.of(accountId)).stream().anyMatch(AccountRef::archived)) {
			throw ProblemException.invalid("accountId", "Escolha uma conta de investimentos.");
		}
	}

	/** Investments of the account with their moves, oldest first. */
	private List<ExistingInvestment> existingOf(UUID accountId) {
		List<Investment> held = investments.ofAccount(accountId);
		Map<UUID, List<InvestmentMove>> rows = held.isEmpty() ? Map.of()
			: moves.ofInvestments(held.stream().map(i -> i.id).toList()).stream().collect(Collectors.groupingBy(m -> m.investmentId));
		return held.stream().map(i -> new ExistingInvestment(i.id, i.assetClass, i.symbol, i.name,
			rows.getOrDefault(i.id, List.of()).stream().map(m -> new ExistingMove(m.kind, m.date, m.quantity, m.amountCents, m.importKey)).toList())).toList();
	}

	/** Keys of these files already stored, in any account. */
	private Set<String> importedKeys(List<ParsedFile> files) {
		List<String> keys = files.stream().filter(f -> f.layout() != FileLayout.POSITION).flatMap(f -> B3Rows.rowKeys(f.rows()).stream()).toList();
		Set<String> found = new HashSet<>();
		for (int i = 0; i < keys.size(); i += KEY_CHUNK) {
			found.addAll(moves.importedKeys(keys.subList(i, Math.min(keys.size(), i + KEY_CHUNK))));
		}
		return found;
	}

	/**
	 * Asks the provider for the market list when none is stored yet. Call it before {@link #preview} and {@link #commit}: those
	 * run in a transaction, and a provider call must not hold a connection while it waits. Without the list the kinds are
	 * guessed by the code.
	 */
	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	public void warmMarketList() {
		if (market.storedB3().isEmpty()) {
			try {
				market.b3List();
			}
			catch (RuntimeException ignored) {
				// The kinds are guessed by the code.
			}
		}
	}

	/** The stored market list (see {@link #warmMarketList}). */
	private Map<String, ListedAsset> listOf() {
		Map<String, MarketAsset> stored = market.storedB3();
		Map<String, ListedAsset> out = new HashMap<>();
		stored.forEach((symbol, a) -> out.put(symbol, new ListedAsset(AssetClass.valueOf(a.assetClass().name()), a.name())));
		return out;
	}

	private ImportPlan planOf(List<ParsedFile> files, UUID accountId) {
		checkAccount(accountId);
		try {
			return B3Plan.buildPlan(files, new B3Plan.Context(listOf(), existingOf(accountId), importedKeys(files)));
		}
		catch (ImportFormatException e) {
			throw ProblemException.invalid("files", e.getMessage());
		}
	}

	/** Checks and rebuilds the files the browser sent. */
	public List<ParsedFile> decode(JsonNode files) {
		try {
			return B3Wire.decode(files, LocalDate.now(clock));
		}
		catch (ImportFormatException e) {
			throw ProblemException.invalid("files", e.getMessage());
		}
	}

	/** What the files propose for the account. Saves nothing (besides the market list, when it was missing). */
	public ImportPlan preview(List<ParsedFile> files, UUID accountId) {
		return planOf(files, accountId);
	}

	private static String label(PlannedAsset asset) {
		return asset.symbol != null ? asset.symbol : asset.name;
	}

	private static Set<String> checkSelection(List<String> selected) {
		if (selected == null || selected.stream().anyMatch(k -> k == null || k.length() > MAX_KEY)) {
			throw ProblemException.invalid("selected", "Seleção inválida.");
		}
		Set<String> set = new LinkedHashSet<>(selected);
		if (set.isEmpty()) {
			throw ProblemException.invalid("selected", "Escolha pelo menos um movimento para importar.");
		}
		return set;
	}

	private record Work(PlannedAsset asset, Set<String> chosen, AssetOutcome outcome) {
	}

	/**
	 * Imports the rows chosen, as one batch, in one transaction. The files are read again, so the server decides what each
	 * key means; keys that are not in the files are ignored. Any row that does not add up stops everything.
	 */
	public ImportResult commit(List<ParsedFile> files, UUID accountId, List<String> selected) {
		Set<String> wanted = checkSelection(selected);
		ImportPlan plan = planOf(files, accountId);
		LocalDate today = LocalDate.now(clock);
		List<Work> work = new ArrayList<>();
		for (PlannedAsset asset : plan.assets()) {
			Set<String> chosen = asset.moves.stream().map(m -> m.key).filter(wanted::contains).collect(Collectors.toCollection(LinkedHashSet::new));
			if (!chosen.isEmpty()) {
				work.add(new Work(asset, chosen, B3Plan.assetOutcome(asset, chosen)));
			}
		}
		if (work.isEmpty()) {
			throw ProblemException.invalid("selected", "Escolha pelo menos um movimento para importar.");
		}
		for (Work w : work) {
			Optional<String> problem = w.outcome().problems().values().stream().findFirst();
			if (problem.isPresent()) {
				throw ProblemException.invalid(label(w.asset()) + ": " + problem.get());
			}
		}

		ImportOrigin source = files.stream().anyMatch(f -> f.layout() != FileLayout.CSV) ? ImportOrigin.B3 : ImportOrigin.CSV;
		String joined = files.stream().map(ParsedFile::name).collect(Collectors.joining(", "));
		InvestmentImport batch = imports.saveAndFlush(new InvestmentImport(source, joined.length() > 300 ? joined.substring(0, 300) : joined, accountId));

		int created = 0;
		int saved = 0;
		long dividends = 0;
		for (Work w : work) {
			PlannedAsset asset = w.asset();
			Map<String, PlannedMove> byKey = new HashMap<>();
			asset.moves.forEach(m -> byKey.put(m.key, m));
			boolean quoted = asset.assetClass.quoted();
			UUID id = asset.investmentId;
			String first = null;
			if (id == null) {
				AssetOutcome.Step buy = w.outcome().order().stream().filter(o -> byKey.get(o.key()).kind == com.yelvo.plannu.investments.internal.dto.PlannedKind.BUY)
					.findFirst().orElseThrow();
				first = buy.key();
				InvestmentInput input = new InvestmentInput(accountId, asset.assetClass, asset.name, quoted ? asset.symbol : null, asset.product, asset.terms);
				id = guarded(asset, byKey.get(buy.key()),
					() -> service.create(input, inputOf(byKey.get(buy.key()), buy, quoted), today, new InvestmentService.Origin(batch.id, buy.key())).investmentId());
				created++;
				saved++;
			}
			// The rest of the asset goes in one go: its history is walked once, not once for each sell.
			List<InvestmentService.Entry> entries = new ArrayList<>();
			for (AssetOutcome.Step o : w.outcome().order()) {
				if (!o.key().equals(first)) {
					PlannedMove move = byKey.get(o.key());
					entries.add(new InvestmentService.Entry(inputOf(move, o, quoted), new InvestmentService.Origin(batch.id, o.key()),
						label(asset) + " em " + B3Plan.brDate(move.date) + ": "));
				}
			}
			service.addMoves(id, entries, today);
			saved += entries.size();
			dividends += w.outcome().dividendsCents();
		}
		return new ImportResult(batch.id, created, saved, work.size(), dividends);
	}

	private static MoveInput inputOf(PlannedMove m, AssetOutcome.Step step, boolean quoted) {
		boolean buy = m.kind == com.yelvo.plannu.investments.internal.dto.PlannedKind.BUY
			|| m.kind == com.yelvo.plannu.investments.internal.dto.PlannedKind.ADJUST;
		MoveKind kind = buy ? MoveKind.BUY : m.kind == com.yelvo.plannu.investments.internal.dto.PlannedKind.SELL ? MoveKind.SELL : MoveKind.DIVIDEND;
		return new MoveInput(kind, m.date, quoted ? step.quantity() : null, m.amountCents,
			kind == MoveKind.SELL && step.closes(), kind == MoveKind.BUY ? MoneySide.before() : MoneySide.here());
	}

	/** A row that fails says which one: the asset and the day come before the reason. */
	private static <T> T guarded(PlannedAsset asset, PlannedMove move, Supplier<T> action) {
		try {
			return action.get();
		}
		catch (ProblemException e) {
			if (e.getStatusCode().is4xxClientError() && e.getBody().getDetail() != null) {
				throw ProblemException.invalid(label(asset) + " em " + B3Plan.brDate(move.date) + ": " + e.getBody().getDetail());
			}
			throw e;
		}
	}

	/**
	 * Removes the moves of a batch, their transactions, and the investments left with nothing. Refuses when something
	 * registered later depends on them: a sell after an imported trade (its cost came from them), or moves that would be
	 * left with no buy.
	 */
	public UndoResult undo(UUID batchId) {
		InvestmentImport batch = imports.findById(batchId).orElseThrow(() -> ProblemException.notFound("Importação não encontrada."));
		List<InvestmentMove> ours = moves.ofBatch(batch.id);
		Set<UUID> touched = ours.stream().map(m -> m.investmentId).collect(Collectors.toCollection(LinkedHashSet::new));
		for (UUID investmentId : touched) {
			List<InvestmentMove> all = moves.ofInvestment(investmentId);
			List<InvestmentMove> mine = all.stream().filter(m -> batch.id.equals(m.importBatchId)).toList();
			List<InvestmentMove> others = all.stream().filter(m -> !batch.id.equals(m.importBatchId)).toList();
			Investment investment = investments.findById(investmentId).orElseThrow();
			String name = investment.symbol != null ? investment.symbol : investment.name;
			InvestmentMove firstTrade = mine.stream().filter(m -> m.kind == MoveKind.BUY || m.kind == MoveKind.SELL).findFirst().orElse(null);
			if (firstTrade != null) {
				InvestmentMove later = null;
				for (InvestmentMove m : others) {
					if (m.kind == MoveKind.SELL && (m.date.isAfter(firstTrade.date) || (m.date.equals(firstTrade.date) && m.seq > firstTrade.seq))) {
						later = m;
					}
				}
				if (later != null) {
					throw ProblemException.conflict("Exclua antes a venda de " + name + " de " + B3Plan.brDate(later.date)
						+ ", que veio depois e usa o custo das compras importadas.");
				}
			}
			if (!others.isEmpty() && mine.stream().anyMatch(m -> m.kind == MoveKind.BUY) && others.stream().noneMatch(m -> m.kind == MoveKind.BUY)) {
				throw ProblemException.conflict(name + " tem movimentos registrados depois da importação que ficariam sem compra. Exclua-os antes de desfazer.");
			}
		}
		List<UUID> ids = ours.stream().map(m -> m.id).toList();
		for (int i = 0; i < ids.size(); i += KEY_CHUNK) {
			List<UUID> chunk = ids.subList(i, Math.min(ids.size(), i + KEY_CHUNK));
			postings.removeOfMoves(chunk);
			moves.deleteByIds(chunk);
		}
		int removed = 0;
		for (UUID investmentId : touched) {
			if (!moves.existsByInvestmentId(investmentId)) {
				investments.deleteById(investmentId);
				removed++;
			}
		}
		imports.delete(batch);
		return new UndoResult(ids.size(), removed);
	}

}
