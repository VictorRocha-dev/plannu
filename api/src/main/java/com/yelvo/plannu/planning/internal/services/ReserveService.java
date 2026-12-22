package com.yelvo.plannu.planning.internal.services;

import com.yelvo.plannu.accounts.AccountActivity;
import com.yelvo.plannu.accounts.AccountBalance;
import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.accounts.AccountOpening;
import com.yelvo.plannu.accounts.AccountRef;
import com.yelvo.plannu.planning.DailyChange;
import com.yelvo.plannu.planning.InvestmentAccountLookup;
import com.yelvo.plannu.planning.ReserveActivity;
import com.yelvo.plannu.planning.ReserveKind;
import com.yelvo.plannu.planning.ReserveMove;
import com.yelvo.plannu.planning.ReserveMovementRow;
import com.yelvo.plannu.planning.internal.dto.MoveKind;
import com.yelvo.plannu.planning.internal.dto.MoveRequest;
import com.yelvo.plannu.planning.internal.dto.MovementResponse;
import com.yelvo.plannu.planning.internal.dto.NewReserveAccountRequest;
import com.yelvo.plannu.planning.internal.dto.PlanMode;
import com.yelvo.plannu.planning.internal.dto.ReserveMonthResponse;
import com.yelvo.plannu.planning.internal.dto.ReserveRequest;
import com.yelvo.plannu.planning.internal.dto.ReserveResponse;
import com.yelvo.plannu.planning.internal.dto.ReserveWithAccountResponse;
import com.yelvo.plannu.planning.internal.dto.YieldRequest;
import com.yelvo.plannu.planning.internal.entities.Reserve;
import com.yelvo.plannu.planning.internal.entities.ReserveAccount;
import com.yelvo.plannu.planning.internal.repositories.ReserveAccountRepository;
import com.yelvo.plannu.planning.internal.repositories.ReserveRepository;
import com.yelvo.plannu.planning.internal.rules.Milestones;
import com.yelvo.plannu.planning.internal.rules.ReserveYield;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The emergency reserve: port of the old reserve.ts. Balances and moves come from the accounts and ledger modules
 * through their public interfaces.
 */
@Service
@Transactional
public class ReserveService {

	private static final String NO_RESERVE = "Reserva não encontrada.";
	private static final Pattern MONTH = Pattern.compile("^\\d{4}-(0[1-9]|1[0-2])$");
	private static final int MAX_HISTORY_MONTHS = 120;
	private static final Map<MoveKind, String> MOVE_NAMES = Map.of(MoveKind.DEPOSIT, "Guardado na reserva",
		MoveKind.WITHDRAWAL, "Resgate da reserva");

	private final ReserveRepository reserves;
	private final ReserveAccountRepository reserveAccounts;
	private final AccountDirectory directory;
	private final AccountActivity balances;
	private final AccountOpening opening;
	private final ReserveActivity activity;
	private final InvestmentAccountLookup investmentAccounts;
	private final Clock clock;

	ReserveService(ReserveRepository reserves, ReserveAccountRepository reserveAccounts, AccountDirectory directory,
			AccountActivity balances, AccountOpening opening, ReserveActivity activity,
			InvestmentAccountLookup investmentAccounts, Clock clock) {
		this.reserves = reserves;
		this.reserveAccounts = reserveAccounts;
		this.directory = directory;
		this.balances = balances;
		this.opening = opening;
		this.activity = activity;
		this.investmentAccounts = investmentAccounts;
		this.clock = clock;
	}

	// ---- reads

	@Transactional(readOnly = true)
	public ReserveResponse get() {
		return read(find(), today());
	}

	/** Money in and out of the linked accounts, newest first, with the balance after each one. */
	@Transactional(readOnly = true)
	public List<MovementResponse> movements(int limit) {
		List<ReserveMovementRow> rows = activity.movements(reserveAccounts.accountIds(), limit);
		Map<UUID, String> names = new HashMap<>();
		directory.accounts(rows.stream().map(ReserveMovementRow::otherAccountId).filter(java.util.Objects::nonNull)
			.distinct().toList()).forEach(account -> names.put(account.id(), account.name()));
		return rows.stream().map(row -> {
			// A move edited as a transaction can end up going the other way.
			boolean reversed = row.reserveKind() == ReserveKind.DEPOSIT && row.cents() < 0
				|| row.reserveKind() == ReserveKind.WITHDRAWAL && row.cents() > 0;
			return new MovementResponse(row.id(), row.date(), row.description(), row.type(),
				reversed ? null : row.reserveKind(), row.reason(), row.notes(), names.get(row.otherAccountId()),
				row.cents(), row.balanceCents());
		}).toList();
	}

	/** What was saved at the end of each of the last months, oldest first; the current month goes until today. */
	@Transactional(readOnly = true)
	public List<ReserveMonthResponse> history(int months) {
		Reserve reserve = reserves.findFirstBy().orElse(null);
		if (reserve == null) {
			return List.of();
		}
		int count = Math.max(1, Math.min(months, MAX_HISTORY_MONTHS));
		Map<YearMonth, Long> changes = new HashMap<>();
		for (DailyChange change : activity.allChanges(reserveAccounts.accountIds())) {
			changes.merge(YearMonth.from(change.date()), change.cents(), Long::sum);
		}
		YearMonth now = YearMonth.now(clock);
		YearMonth since = YearMonth.from(reserve.createdAt.atZone(clock.getZone()));
		List<ReserveMonthResponse> history = new ArrayList<>(count);
		for (int i = 0; i < count; i++) {
			YearMonth month = now.minusMonths(count - 1 - i);
			// The current month takes everything, as the balance of the accounts does.
			long cents = changes.entrySet().stream()
				.filter(e -> month.equals(now) || !e.getKey().isAfter(month)).mapToLong(Map.Entry::getValue).sum();
			// The money outside the app has no history: it counts from the month the reserve was set up.
			boolean extra = month.equals(now) || !month.isBefore(since);
			history.add(new ReserveMonthResponse(month.toString(), cents + (extra ? reserve.extraCents : 0)));
		}
		return history;
	}

	// ---- the plan

	/** Creates the reserve, or changes its plan. */
	public ReserveResponse save(ReserveRequest in) {
		saveReserve(in, today());
		return get();
	}

	/** Saves the reserve with an account of its own, created here. The other linked accounts stay. */
	public ReserveWithAccountResponse saveWithAccount(ReserveRequest in, NewReserveAccountRequest account) {
		if (account.balanceCents() < 0) {
			throw ProblemException.invalid("account.balanceCents", "Informe quanto você já tem guardado.");
		}
		UUID id = opening.open(account.name().trim(), account.institution(), account.color(), false, account.balanceCents());
		List<UUID> ids = new ArrayList<>(in.accountIds());
		ids.add(id);
		saveReserve(new ReserveRequest(in.targetCents(), in.extraCents(), ids, in.yieldKind(), in.cdiShare(),
			in.cdiRate(), in.fixedRate(), in.planMode(), in.monthlyCents(), in.targetMonth(), in.milestones()), today());
		return new ReserveWithAccountResponse(id, get());
	}

	/** Deletes the reserve. The transactions stay as they were. */
	public void delete() {
		reserveAccounts.deleteAllLinks();
		reserves.findFirstBy().ifPresent(reserves::delete);
	}

	/** Keeps a step from being celebrated twice. Nothing happens without a reserve. */
	public void celebrate(long cents) {
		if (cents < 0) {
			throw ProblemException.invalid("cents", "Etapa inválida.");
		}
		reserves.findFirstBy().ifPresent(reserve -> reserve.celebratedCents = Math.max(reserve.celebratedCents, cents));
	}

	// ---- moves

	/** Puts money in the reserve or takes it out: a transfer, or an income or expense when the other side is not an account. */
	public UUID move(MoveRequest in) {
		LocalDate today = today();
		boolean deposit = in.kind() == MoveKind.DEPOSIT;
		long amount = in.amountCents();
		if (amount <= 0) {
			throw ProblemException.invalid("amountCents", "Informe o valor.");
		}
		if (in.date().isAfter(today)) {
			throw ProblemException.invalid("date", "Escolha uma data até hoje.");
		}
		if (in.accountId().equals(in.otherAccountId())) {
			throw ProblemException.invalid("otherAccountId", "Escolha duas contas diferentes.");
		}
		if (!reserveAccounts.existsByAccountId(in.accountId())) {
			throw ProblemException.invalid("accountId", "Escolha uma conta da reserva.");
		}
		if (!deposit) {
			// Check and post as one step: a second withdrawal waits here until this one is committed, then sees its balance.
			reserves.lockFirst();
		}
		long balance = balances.balances(List.of(in.accountId()), today).getOrDefault(in.accountId(), AccountBalance.ZERO)
			.balanceCents();
		if (!deposit && amount > balance) {
			throw ProblemException.invalid("amountCents", "O valor é maior do que o saldo guardado nesta conta.");
		}
		if (in.otherAccountId() != null) {
			if (!directory.accountExists(in.otherAccountId())) {
				throw ProblemException.invalid("otherAccountId", "Conta não encontrada.");
			}
			if (reserveAccounts.existsByAccountId(in.otherAccountId())) {
				throw ProblemException.invalid("otherAccountId", "Esta conta já faz parte da reserva. Escolha outra.");
			}
		}
		String notes = in.notes() == null || in.notes().isBlank() ? null : in.notes().trim();
		return activity.post(new ReserveMove(deposit ? ReserveKind.DEPOSIT : ReserveKind.WITHDRAWAL, amount,
			in.accountId(), in.otherAccountId(), in.date(), deposit ? null : in.reason(), notes));
	}

	/**
	 * Adds the yield to a linked account. It is a balance adjustment: the account grows and the month's income does
	 * not. The next estimate starts the day after yesterday.
	 */
	public void postYield(YieldRequest in) {
		if (in.amountCents() <= 0) {
			throw ProblemException.invalid("amountCents", "Informe o valor do rendimento.");
		}
		if (!reserveAccounts.existsByAccountId(in.accountId())) {
			throw ProblemException.invalid("accountId", "Escolha uma conta da reserva.");
		}
		LocalDate date = today().minusDays(1);
		activity.postYield(in.accountId(), in.amountCents(), date);
		reserves.findFirstBy().ifPresent(reserve -> {
			if (date.isAfter(reserve.yieldSince)) {
				reserve.yieldSince = date;
			}
		});
	}

	// ---- helpers

	private void saveReserve(ReserveRequest in, LocalDate today) {
		validate(in, today);
		Set<UUID> ids = new LinkedHashSet<>(in.accountIds());
		for (UUID id : ids) {
			if (!directory.accountExists(id)) {
				throw ProblemException.invalid("accountIds", "Conta não encontrada.");
			}
			// The same money would count as reserve and as investment.
			if (investmentAccounts.isInvestmentAccount(id)) {
				throw ProblemException.invalid("accountIds", "Esta conta é dos seus investimentos. Escolha outra para a reserva.");
			}
		}
		long[] milestones = in.milestones() == null ? null
			: Milestones.normalize(in.milestones().stream().mapToLong(Long::longValue).toArray(), in.targetCents())
				.stream().mapToLong(Long::longValue).toArray();

		Optional<Reserve> existing = reserves.findFirstBy();
		if (existing.isEmpty()) {
			// Idempotent create: a concurrent first save waits here and goes on as an edit.
			reserves.insertIfAbsent(in.targetCents(), in.cdiRate(), today);
		}
		Set<UUID> before = new HashSet<>(reserveAccounts.accountIds());
		long beforeTarget = existing.map(r -> r.targetCents).orElse(0L);
		long beforeExtra = existing.map(r -> r.extraCents).orElse(0L);
		long[] beforeSteps = existing.map(r -> r.milestones).orElse(null);

		Reserve reserve = existing.orElseGet(() -> reserves.findFirstBy().orElseThrow());
		reserve.targetCents = in.targetCents();
		reserve.extraCents = in.extraCents();
		reserve.yieldKind = in.yieldKind();
		reserve.cdiShare = in.cdiShare();
		reserve.cdiRate = in.cdiRate();
		reserve.fixedRate = in.fixedRate();
		reserve.planMode = in.planMode();
		reserve.monthlyCents = in.monthlyCents();
		reserve.targetMonth = in.targetMonth();
		reserve.milestones = milestones;
		reserves.save(reserve);
		reserveAccounts.deleteAllLinks();
		reserveAccounts.saveAll(ids.stream().map(ReserveAccount::new).toList());

		// What was already reached under the new steps is not news, so it is never celebrated.
		boolean changedAccounts = existing.isPresent() && !before.equals(ids);
		// A newly linked account does not yield for the time before the link.
		if (changedAccounts) {
			reserve.yieldSince = today;
		}
		boolean changedSteps = existing.isEmpty() || changedAccounts || beforeTarget != in.targetCents()
			|| !Arrays.equals(beforeSteps, milestones) || beforeExtra != in.extraCents();
		if (changedSteps) {
			long current = currentCents(reserve, List.copyOf(ids), today);
			reserve.celebratedCents = Milestones.reached(Milestones.of(reserve.milestones, reserve.targetCents, current));
		}
	}

	private ReserveResponse read(Reserve reserve, LocalDate today) {
		List<UUID> ids = reserveAccounts.accountIds();
		Map<UUID, AccountBalance> accountBalances = balances.balances(ids, today);
		List<AccountRef> refs = directory.accounts(ids);
		List<ReserveResponse.AccountResponse> accounts = refs.stream().map(ref -> new ReserveResponse.AccountResponse(
			ref.id(), ref.name(), ref.institution(), ref.color(),
			accountBalances.getOrDefault(ref.id(), AccountBalance.ZERO).balanceCents(), ref.includeInTotal())).toList();
		long current = accounts.stream().mapToLong(ReserveResponse.AccountResponse::balanceCents).sum() + reserve.extraCents;
		// Yesterday is the last closed day.
		LocalDate until = today.minusDays(1);
		long openingCents = activity.balanceThrough(ids, reserve.yieldSince);
		long pending = ReserveYield.accrued(openingCents, activity.changes(ids, reserve.yieldSince, until),
			reserve.yieldSince, until, ReserveYield.annual(reserve.yieldKind, reserve.cdiShare, reserve.cdiRate, reserve.fixedRate));
		List<Long> steps = reserve.milestones == null ? null : Arrays.stream(reserve.milestones).boxed().toList();
		return new ReserveResponse(new ReserveResponse.Plan(reserve.targetCents, reserve.extraCents, ids,
			reserve.yieldKind, reserve.cdiShare, reserve.cdiRate, reserve.fixedRate, reserve.planMode,
			reserve.monthlyCents, reserve.targetMonth, steps, reserve.celebratedCents, reserve.yieldSince),
			current, accounts, pending);
	}

	private long currentCents(Reserve reserve, List<UUID> ids, LocalDate today) {
		return balances.balances(ids, today).values().stream().mapToLong(AccountBalance::balanceCents).sum()
			+ reserve.extraCents;
	}

	private Reserve find() {
		return reserves.findFirstBy().orElseThrow(() -> ProblemException.notFound(NO_RESERVE));
	}

	private LocalDate today() {
		return LocalDate.now(clock);
	}

	private static boolean isRate(double value, double max) {
		return Double.isFinite(value) && value >= 0 && value <= max;
	}

	private static void validate(ReserveRequest in, LocalDate today) {
		if (in.targetCents() <= 0) {
			throw ProblemException.invalid("targetCents", "Informe o valor da sua reserva.");
		}
		if (in.extraCents() < 0) {
			throw ProblemException.invalid("extraCents", "Valor guardado fora das contas inválido.");
		}
		if (in.monthlyCents() < 0) {
			throw ProblemException.invalid("monthlyCents", "Valor por mês inválido.");
		}
		if (!isRate(in.cdiShare(), 5)) {
			throw ProblemException.invalid("cdiShare", "Informe um percentual do CDI entre 0% e 500%.");
		}
		if (!isRate(in.cdiRate(), 1)) {
			throw ProblemException.invalid("cdiRate", "Informe uma taxa do CDI entre 0% e 100% ao ano.");
		}
		if (!isRate(in.fixedRate(), 1)) {
			throw ProblemException.invalid("fixedRate", "Informe um rendimento entre 0% e 100% ao ano.");
		}
		if (in.milestones() != null && in.milestones().size() > Milestones.MAX) {
			throw ProblemException.invalid("milestones", "Use no máximo " + Milestones.MAX + " etapas.");
		}
		if (in.planMode() == PlanMode.DATE && !(in.targetMonth() != null && MONTH.matcher(in.targetMonth()).matches()
			&& in.targetMonth().compareTo(YearMonth.from(today).toString()) > 0)) {
			throw ProblemException.invalid("targetMonth", "Escolha um mês depois deste.");
		}
	}

}
