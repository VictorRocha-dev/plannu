package com.yelvo.plannu.investments.internal.services;

import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.accounts.AccountRef;
import com.yelvo.plannu.investments.InvestmentKind;
import com.yelvo.plannu.investments.InvestmentPostings;
import com.yelvo.plannu.investments.internal.dto.SideType;
import com.yelvo.plannu.investments.internal.entities.Investment;
import com.yelvo.plannu.investments.internal.entities.InvestmentMove;
import com.yelvo.plannu.investments.internal.repositories.InvestmentAccountRepository;
import com.yelvo.plannu.investments.internal.repositories.InvestmentMoveRepository;
import com.yelvo.plannu.investments.internal.repositories.InvestmentRepository;
import com.yelvo.plannu.investments.internal.rules.AssetClass;
import com.yelvo.plannu.investments.internal.rules.B3Plan;
import com.yelvo.plannu.investments.internal.rules.FixedProduct;
import com.yelvo.plannu.investments.internal.rules.FixedTerms;
import com.yelvo.plannu.investments.internal.rules.IndexKind;
import com.yelvo.plannu.investments.internal.rules.Move;
import com.yelvo.plannu.investments.internal.rules.MoveKind;
import com.yelvo.plannu.investments.internal.rules.Position;
import com.yelvo.plannu.investments.internal.rules.PositionFailure;
import com.yelvo.plannu.investments.internal.rules.Positions;
import com.yelvo.plannu.market.MarketData;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Investments and their moves. Port of web/src/server/investments.ts. An investment account holds what was put in: a buy
 * brings money by transfer and a sell takes it out, with the gain posted as a balance adjustment, so the month's income
 * and expenses never move. What each investment is worth today lives only here.
 */
@Service
@Transactional
public class InvestmentService {

	/** First day with rates to compare with. */
	private static final LocalDate FIRST_DATE = LocalDate.of(1995, 1, 1);
	private static final String NOT_FOUND = "Investimento não encontrado.";
	/**
	 * What a position walks over is the moves it was built from, so the work to read one grows with them. These caps are far
	 * above what a person registers (a trade a day for twenty years is 5,000) and keep a position, the evolution and an import
	 * within a few seconds of CPU whatever the account holds. A server sets its own in plannu.limits.*.
	 */
	static final String MAX_MOVES_PER_INVESTMENT = "${plannu.limits.investment-moves:5000}";
	static final String MAX_MOVES = "${plannu.limits.workspace-moves:20000}";
	static final String MAX_INVESTMENTS = "${plannu.limits.investments:1000}";

	private final InvestmentRepository investments;
	private final InvestmentMoveRepository moves;
	private final InvestmentAccountRepository investmentAccounts;
	private final AccountDirectory directory;
	private final InvestmentPostings postings;
	private final MarketData market;
	private final Clock clock;
	private final int maxMovesPerInvestment;
	private final int maxMoves;
	private final int maxInvestments;

	InvestmentService(InvestmentRepository investments, InvestmentMoveRepository moves,
			InvestmentAccountRepository investmentAccounts, AccountDirectory directory, InvestmentPostings postings,
			MarketData market, Clock clock, @Value(MAX_MOVES_PER_INVESTMENT) int maxMovesPerInvestment,
			@Value(MAX_MOVES) int maxMoves, @Value(MAX_INVESTMENTS) int maxInvestments) {
		this.maxMovesPerInvestment = maxMovesPerInvestment;
		this.maxMoves = maxMoves;
		this.maxInvestments = maxInvestments;
		this.investments = investments;
		this.moves = moves;
		this.investmentAccounts = investmentAccounts;
		this.directory = directory;
		this.postings = postings;
		this.market = market;
		this.clock = clock;
	}

	/** What {@link #create} made: the investment and its first buy. */
	public record Created(UUID investmentId, UUID moveId) {
	}

	/** Which row of which file a move came from, to tag it. */
	public record Origin(UUID batchId, String key) {
	}

	// ---- investments

	public Created create(InvestmentInput input, MoveInput first) {
		return create(input, first, LocalDate.now(clock), null);
	}

	/** Adds an investment with its first buy. A paper already held in the same account gets one more buy instead of a second line. */
	public Created create(InvestmentInput input, MoveInput first, LocalDate today, Origin origin) {
		checkDetails(input.assetClass(), input.name(), input.symbol(), input.product(), input.terms());
		if (first.kind() != MoveKind.BUY) {
			throw ProblemException.invalid("first.kind", "Comece pelo valor investido.");
		}
		if (!investmentAccounts.existsByAccountId(input.accountId())
			|| directory.accounts(List.of(input.accountId())).stream().anyMatch(AccountRef::archived)) {
			throw ProblemException.invalid("accountId", "Escolha uma conta de investimentos.");
		}
		FixedTerms terms = input.terms();
		if (input.assetClass() == AssetClass.FIXED && terms.maturity() != null && !terms.maturity().isAfter(first.date())) {
			throw ProblemException.invalid("terms.maturity", "O vencimento precisa ser depois da data da aplicação.");
		}
		String symbol = input.assetClass().quoted() ? input.symbol() : null;
		Optional<Investment> held = symbol == null ? Optional.empty()
			: investments.findFirstByAccountIdAndAssetClassAndSymbol(input.accountId(), input.assetClass(), symbol);
		if (held.isEmpty() && investments.count() >= maxInvestments) {
			throw ProblemException.invalid("Você chegou ao limite de " + format(maxInvestments) + " investimentos. Exclua os que não usa mais.");
		}
		Investment investment = held.orElseGet(() -> {
			Investment created = new Investment(input.accountId(), input.assetClass(), symbol);
			created.describe(input.name().strip(), input.product(), input.terms());
			return investments.saveAndFlush(created);
		});
		UUID moveId = addMove(investment.id, first, today, origin);
		return new Created(investment.id, moveId);
	}

	/** Name, kind and yield. The class, the symbol and the account stay. */
	public void update(UUID id, String name, FixedProduct product, FixedTerms terms) {
		Investment investment = find(id);
		checkDetails(investment.assetClass, name, investment.symbol, product, terms);
		investment.describe(name.strip(), product, terms);
	}

	/** Removes the investment, its moves and the lançamentos they made, so the accounts go back to what they were. */
	public void delete(UUID id) {
		Investment investment = find(id);
		List<UUID> moveIds = moves.ofInvestment(id).stream().map(m -> m.id).toList();
		postings.removeOfMoves(moveIds);
		moves.deleteOfInvestment(id);
		investments.delete(investment);
	}

	// ---- validation of the details

	private static void checkTerms(FixedTerms terms) {
		boolean isShare = terms.index() == IndexKind.CDI || terms.index() == IndexKind.SELIC;
		if (!Double.isFinite(terms.rate()) || terms.rate() < 0 || terms.rate() > (isShare ? 5 : 1)) {
			throw ProblemException.invalid("terms.rate", isShare ? "Informe um percentual entre 0% e 500%."
				: "Informe uma taxa entre 0% e 100% ao ano.");
		}
	}

	private static void checkDetails(AssetClass assetClass, String name, String symbol, FixedProduct product, FixedTerms terms) {
		if (name == null || name.isBlank()) {
			throw ProblemException.invalid("name", "Informe o nome do investimento.");
		}
		if (assetClass.quoted() && !Positions.isSymbol(symbol)) {
			throw ProblemException.invalid("symbol", "Escolha o investimento na busca.");
		}
		if (assetClass != AssetClass.FIXED) {
			return;
		}
		if (terms == null) {
			throw ProblemException.invalid("terms", "Informe quanto ele rende.");
		}
		checkTerms(terms);
	}

	// ---- moves

	public UUID addMove(UUID investmentId, MoveInput input) {
		return addMove(investmentId, input, LocalDate.now(clock), null);
	}

	public UUID addMove(UUID investmentId, MoveInput input, LocalDate today, Origin origin) {
		Investment investment = find(investmentId);
		checkRoom(investmentId, 1);
		boolean trades = input.kind() == MoveKind.BUY || input.kind() == MoveKind.SELL;
		// A sell keeps the cost it had: a trade before it would change what it took out.
		InvestmentMove move = build(investment, input, today, origin, trades ? moves.lastDateOfKind(investmentId, MoveKind.SELL) : null);
		moves.saveAndFlush(move);
		// Only a sell has a gain, and working it out is what reads the whole history.
		long gain = input.kind() == MoveKind.SELL ? gainOf(investment, move.id) : 0;
		return settle(investment, move, input, gain);
	}

	/** A move to register, as {@link #addMoves} takes it: what, where it came from and what to say when it is refused. */
	public record Entry(MoveInput input, Origin origin, String context) {
	}

	/**
	 * Registers moves of one investment that are in the order they happened (an import), one transaction for all of them.
	 * Each gets the same checks, the same cost and the same lançamentos as {@link #addMove} would give it, but the history
	 * is read and walked once, not once for each sell: a file of thousands of rows is not thousands of full recalculations.
	 */
	public List<UUID> addMoves(UUID investmentId, List<Entry> entries, LocalDate today) {
		if (entries.isEmpty()) {
			return List.of();
		}
		Investment investment = find(investmentId);
		checkRoom(investmentId, entries.size());
		LocalDate lastSell = moves.lastDateOfKind(investmentId, MoveKind.SELL);
		List<InvestmentMove> created = new ArrayList<>(entries.size());
		for (Entry entry : entries) {
			MoveInput input = entry.input();
			boolean trades = input.kind() == MoveKind.BUY || input.kind() == MoveKind.SELL;
			LocalDate sellsUntil = trades ? lastSell : null;
			InvestmentMove move = described(entry, () -> build(investment, input, today, entry.origin(), sellsUntil));
			if (input.kind() == MoveKind.SELL && (lastSell == null || input.date().isAfter(lastSell))) {
				lastSell = input.date();
			}
			created.add(move);
		}
		moves.saveAllAndFlush(created);
		Map<UUID, Long> gains = gainsOf(investment, created, entries);
		List<UUID> ids = new ArrayList<>(created.size());
		for (int i = 0; i < created.size(); i++) {
			ids.add(settle(investment, created.get(i), entries.get(i).input(), gains.getOrDefault(created.get(i).id, 0L)));
		}
		return ids;
	}

	private static <T> T described(Entry entry, java.util.function.Supplier<T> action) {
		try {
			return action.get();
		}
		catch (ProblemException e) {
			throw contextual(entry, e);
		}
	}

	/** A refusal that says which row it is about: the asset and the day come before the reason. */
	private static ProblemException contextual(Entry entry, ProblemException e) {
		if (entry.context() != null && e.getStatusCode().is4xxClientError() && e.getBody().getDetail() != null) {
			return ProblemException.invalid(entry.context() + e.getBody().getDetail());
		}
		return e;
	}

	private void checkRoom(UUID investmentId, int adding) {
		if (moves.countByInvestmentId(investmentId) + adding > maxMovesPerInvestment) {
			throw ProblemException.invalid("Cada investimento aceita até " + format(maxMovesPerInvestment) + " movimentos.");
		}
		if (moves.count() + adding > maxMoves) {
			throw ProblemException.invalid("O Plannu guarda até " + format(maxMoves) + " movimentos de investimentos por conta. "
				+ "Exclua os que não usa mais para registrar novos.");
		}
	}

	private static String format(int n) {
		return String.format(java.util.Locale.forLanguageTag("pt-BR"), "%,d", n);
	}

	/** Checks a move against its investment and gives the row, not saved yet. */
	private InvestmentMove build(Investment investment, MoveInput input, LocalDate today, Origin origin, LocalDate lastSell) {
		if (input.date().isAfter(today)) {
			throw ProblemException.invalid("date", "Escolha uma data até hoje.");
		}
		if (input.date().isBefore(FIRST_DATE)) {
			throw ProblemException.invalid("date", "Escolha uma data a partir de 1995.");
		}
		if (input.amountCents() < 0 || (input.amountCents() == 0 && input.kind() != MoveKind.VALUE)) {
			throw ProblemException.invalid("amountCents", "Informe o valor.");
		}
		boolean quoted = investment.assetClass.quoted();
		if (quoted && input.kind() == MoveKind.VALUE) {
			throw ProblemException.invalid("kind", "Este investimento já acompanha o preço do mercado.");
		}
		Double quantity = null;
		if (quoted && input.kind() != MoveKind.DIVIDEND) {
			quantity = Positions.roundQuantity(input.quantity() == null ? 0 : input.quantity());
			if (!Double.isFinite(quantity) || quantity <= 0) {
				throw ProblemException.invalid("quantity", "Informe a quantidade.");
			}
		}
		if (input.kind() != MoveKind.VALUE) {
			if (input.side().type() == SideType.BEFORE && input.kind() != MoveKind.BUY) {
				throw ProblemException.invalid("side", "Escolha para onde vai o dinheiro.");
			}
			if (input.side().type() == SideType.ACCOUNT
				&& (input.side().accountId() == null || !directory.accountExists(input.side().accountId()))) {
				throw ProblemException.invalid("side.accountId", "Conta não encontrada.");
			}
		}
		if (lastSell != null && input.date().isBefore(lastSell)) {
			throw ProblemException.invalid("date", "Já existe um resgate em " + B3Plan.brDate(lastSell) + ". Registre a partir dessa data.");
		}
		InvestmentMove move = new InvestmentMove(investment.id, input.kind(), input.date(), quantity, input.amountCents(),
			input.kind() == MoveKind.SELL && input.closes());
		if (origin != null) {
			move.importBatchId = origin.batchId();
			move.importKey = origin.key();
		}
		return move;
	}

	/** What a saved move brings: the cost of a sell, its lançamento and the adjustment for the gain. */
	private UUID settle(Investment investment, InvestmentMove move, MoveInput input, long gain) {
		if (input.kind() == MoveKind.SELL) {
			move.costOutCents = input.amountCents() - gain;
		}
		if (input.kind() != MoveKind.VALUE) {
			postMoney(move, input, investment);
		}
		if (gain != 0 && investment.accountId != null) {
			postings.postAdjustment(investment.accountId, gain, input.date(), describe("Resultado", investment), move.id, InvestmentKind.GAIN);
		}
		return move.id;
	}

	/**
	 * The gain of each new sell, walking the history once. A sell is tried on a copy first, so it is worked out the way
	 * {@link #gainOf} does (cost not fixed yet) and then applied with the cost it was given, the way the next move will see it.
	 */
	private Map<UUID, Long> gainsOf(Investment investment, List<InvestmentMove> created, List<Entry> entries) {
		Map<UUID, Integer> position = new HashMap<>();
		for (int i = 0; i < created.size(); i++) {
			position.put(created.get(i).id, i);
		}
		Map<UUID, Long> gains = new HashMap<>();
		if (entries.stream().noneMatch(e -> e.input().kind() == MoveKind.SELL)) {
			return gains;
		}
		List<InvestmentMove> rows = moves.ofInvestment(investment.id);
		Positions.Walk walk = new Positions.Walk(investment.assetClass, investment.terms(), market.readRates());
		for (int index = 0; index < rows.size(); index++) {
			InvestmentMove row = rows.get(index);
			Integer entry = position.get(row.id);
			if (entry == null || row.kind != MoveKind.SELL) {
				walk.apply(index, row.toMove());
				continue;
			}
			Positions.Walk probe = walk.copy();
			try {
				probe.apply(index, row.toMove());
			}
			catch (PositionFailure failure) {
				throw contextual(entries.get(entry), failed(failure));
			}
			long gain = probe.gain(index);
			gains.put(row.id, gain);
			walk.apply(index, new Move(row.kind, row.date, row.quantity, row.amountCents, row.closes, row.amountCents - gain));
		}
		return gains;
	}

	private static ProblemException failed(PositionFailure failure) {
		return ProblemException.invalid(failure.reason() == PositionFailure.Reason.NOTHING_HELD
			? "Nessa data não havia nada investido para resgatar." : "A quantidade é maior do que a que você tinha nessa data.");
	}

	private static String describe(String what, Investment investment) {
		return what + ": " + (investment.symbol != null ? investment.symbol : investment.name);
	}

	/** The lançamento of a move. Money that stays in the account posts nothing, except for what the investment paid. */
	private void postMoney(InvestmentMove move, MoveInput input, Investment investment) {
		UUID own = investment.accountId;
		// Choosing the investment account itself is the same as leaving the money there.
		UUID other = input.side().type() == SideType.ACCOUNT && !input.side().accountId().equals(own) ? input.side().accountId() : null;
		if (input.kind() == MoveKind.DIVIDEND) {
			UUID account = other != null ? other : own;
			if (account != null) {
				postings.postIncome(account, input.amountCents(), input.date(), describe("Proventos", investment), move.id, InvestmentKind.DIVIDEND);
			}
		}
		else if (own != null && other != null) {
			boolean buy = input.kind() == MoveKind.BUY;
			postings.postTransfer(buy ? other : own, buy ? own : other, input.amountCents(), input.date(),
				describe(buy ? "Aplicação" : "Resgate", investment), move.id, buy ? InvestmentKind.BUY : InvestmentKind.SELL);
		}
		else if (own != null && input.side().type() == SideType.BEFORE) {
			postings.postAdjustment(own, input.amountCents(), input.date(), describe("Já investido", investment), move.id, InvestmentKind.BUY);
		}
	}

	/** Gain of the move just added, 0 when it is not a sell. Refuses moves that do not add up. */
	private long gainOf(Investment investment, UUID moveId) {
		List<InvestmentMove> rows = moves.ofInvestment(investment.id);
		List<Move> list = rows.stream().map(InvestmentMove::toMove).toList();
		try {
			Position position = Positions.positionOf(investment.assetClass, investment.terms(), list, market.readRates(),
				rows.get(rows.size() - 1).date);
			int index = rows.stream().map(m -> m.id).toList().indexOf(moveId);
			return position.gains().getOrDefault(index, 0L);
		}
		catch (PositionFailure failure) {
			throw failed(failure);
		}
	}

	/** Undoes a move and its lançamentos. The only buy goes just with the investment; a trade only after the sells that came later. */
	public void deleteMove(UUID moveId) {
		InvestmentMove move = moves.findById(moveId).orElseThrow(() -> ProblemException.notFound("Movimento não encontrado."));
		if (move.kind == MoveKind.BUY && moves.countOfKind(move.investmentId, MoveKind.BUY) == 1) {
			throw ProblemException.conflict("Esta é a única aplicação. Para desfazer, exclua o investimento.");
		}
		if (move.kind == MoveKind.BUY || move.kind == MoveKind.SELL) {
			List<InvestmentMove> later = moves.sellsAfter(move.investmentId, MoveKind.SELL, moveId, move.date, move.seq);
			if (!later.isEmpty()) {
				throw ProblemException.conflict("Exclua antes o resgate de " + B3Plan.brDate(later.get(0).date) + ", que veio depois.");
			}
		}
		postings.removeOfMoves(List.of(moveId));
		moves.deleteByIds(List.of(moveId));
	}

	private Investment find(UUID id) {
		return investments.findById(id).orElseThrow(() -> ProblemException.notFound(NOT_FOUND));
	}

}
