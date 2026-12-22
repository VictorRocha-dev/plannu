package com.yelvo.plannu.accounts.internal.services;

import com.yelvo.plannu.accounts.AccountActivity;
import com.yelvo.plannu.accounts.AccountBalance;
import com.yelvo.plannu.accounts.AccountHoldings;
import com.yelvo.plannu.accounts.internal.dto.AccountPatchRequest;
import com.yelvo.plannu.accounts.internal.dto.AccountRequest;
import com.yelvo.plannu.accounts.internal.dto.AccountResponse;
import com.yelvo.plannu.accounts.internal.entities.Account;
import com.yelvo.plannu.accounts.internal.entities.AccountKind;
import com.yelvo.plannu.accounts.internal.repositories.AccountRepository;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class AccountService {

	private static final String NOT_FOUND = "Conta não encontrada.";

	private final AccountRepository accounts;
	private final AccountActivity activity;
	private final AccountHoldings holdings;
	private final Clock clock;

	AccountService(AccountRepository accounts, AccountActivity activity, AccountHoldings holdings, Clock clock) {
		this.accounts = accounts;
		this.activity = activity;
		this.holdings = holdings;
		this.clock = clock;
	}

	public List<AccountResponse> list(boolean includeArchived, LocalDate until) {
		List<Account> found = accounts.list(includeArchived);
		Map<UUID, AccountBalance> balances = activity.balances(found.stream().map(a -> a.id).toList(), untilOrMonthEnd(until));
		return found.stream().map(a -> AccountResponse.from(a, balances.getOrDefault(a.id, AccountBalance.ZERO))).toList();
	}

	public AccountResponse get(UUID id, LocalDate until) {
		return respond(find(id), until);
	}

	public AccountResponse create(AccountRequest request) {
		Account account = new Account(request.name().trim(), request.institution(), kindOf(request),
			request.color(), includeInTotalOf(request), accounts.nextPosition());
		accounts.save(account);
		if (request.initialBalanceCents() != null) {
			activity.recordOpeningBalance(account.id, request.initialBalanceCents());
		}
		return respond(account, null);
	}

	public AccountResponse update(UUID id, AccountRequest request) {
		Account account = find(id);
		account.name = request.name().trim();
		account.institution = request.institution();
		account.kind = kindOf(request);
		account.color = request.color();
		account.includeInTotal = includeInTotalOf(request);
		return respond(account, null);
	}

	public AccountResponse patch(UUID id, AccountPatchRequest request) {
		if (request.archived() == null && request.inTotal() == null) {
			throw ProblemException.invalid("Informe archived ou inTotal.");
		}
		Account account = find(id);
		if (request.archived() != null) {
			account.archived = request.archived();
		}
		if (request.inTotal() != null) {
			account.includeInTotal = request.inTotal();
		}
		return respond(account, null);
	}

	public void delete(UUID id) {
		Account account = find(id);
		if (activity.hasTransactions(id)) {
			throw ProblemException.conflict("Esta conta tem lançamentos. Arquive em vez de excluir.");
		}
		if (holdings.holdsInvestments(id)) {
			throw ProblemException.conflict("Esta conta tem investimentos. Arquive em vez de excluir.");
		}
		// Its investment_accounts row goes with it (ON DELETE CASCADE) and the cards it paid lose it by themselves
		// (ON DELETE SET NULL on cards_payment_account_fk).
		accounts.delete(account);
	}

	/** True when the account exists in the current workspace (rows of other workspaces are invisible). */
	boolean exists(UUID id) {
		return accounts.existsById(id);
	}

	private AccountResponse respond(Account account, LocalDate until) {
		AccountBalance balance = activity.balances(List.of(account.id), untilOrMonthEnd(until))
			.getOrDefault(account.id, AccountBalance.ZERO);
		return AccountResponse.from(account, balance);
	}

	/** The forecast of the list runs to the end of the current month unless the caller views another period. */
	private LocalDate untilOrMonthEnd(LocalDate until) {
		return until != null ? until : YearMonth.now(clock).atEndOfMonth();
	}

	private Account find(UUID id) {
		return accounts.findById(id).orElseThrow(() -> ProblemException.notFound(NOT_FOUND));
	}

	private static AccountKind kindOf(AccountRequest request) {
		return request.kind() == null ? AccountKind.CHECKING : request.kind();
	}

	private static boolean includeInTotalOf(AccountRequest request) {
		return !Boolean.FALSE.equals(request.includeInTotal());
	}

}
