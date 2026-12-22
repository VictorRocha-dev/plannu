package com.yelvo.plannu.investments.internal.services;

import com.yelvo.plannu.accounts.AccountActivity;
import com.yelvo.plannu.accounts.AccountBalance;
import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.accounts.AccountOpening;
import com.yelvo.plannu.accounts.AccountRef;
import com.yelvo.plannu.investments.internal.dto.InvestmentAccountResponse;
import com.yelvo.plannu.investments.internal.entities.InvestmentAccount;
import com.yelvo.plannu.investments.internal.repositories.InvestmentAccountRepository;
import com.yelvo.plannu.investments.internal.repositories.InvestmentRepository;
import com.yelvo.plannu.planning.ReserveAccountLookup;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The accounts that hold investments: which ones, and a new one opened for the purpose.
 */
@Service
@Transactional
public class InvestmentAccountService {

	private final InvestmentAccountRepository links;
	private final InvestmentRepository investments;
	private final AccountDirectory directory;
	private final AccountOpening opening;
	private final AccountActivity balances;
	private final ReserveAccountLookup reserveAccounts;
	private final Clock clock;

	InvestmentAccountService(InvestmentAccountRepository links, InvestmentRepository investments, AccountDirectory directory,
			AccountOpening opening, AccountActivity balances, ReserveAccountLookup reserveAccounts, Clock clock) {
		this.links = links;
		this.investments = investments;
		this.directory = directory;
		this.opening = opening;
		this.balances = balances;
		this.reserveAccounts = reserveAccounts;
		this.clock = clock;
	}

	@Transactional(readOnly = true)
	public List<InvestmentAccountResponse> list() {
		return respond(links.accountIds());
	}

	/** The given accounts with their balances, by position and name. */
	List<InvestmentAccountResponse> respond(List<UUID> ids) {
		List<AccountRef> accounts = directory.accounts(ids);
		Map<UUID, AccountBalance> balance = balances.balances(accounts.stream().map(AccountRef::id).toList(), LocalDate.now(clock));
		return accounts.stream().map(a -> new InvestmentAccountResponse(a.id(), a.name(), a.institution(), a.color(),
			balance.getOrDefault(a.id(), AccountBalance.ZERO).balanceCents(), a.includeInTotal(), a.archived())).toList();
	}

	/** Replaces the accounts that hold investments. */
	public List<InvestmentAccountResponse> save(List<UUID> accountIds) {
		Set<UUID> unique = new LinkedHashSet<>(accountIds);
		if (unique.isEmpty()) {
			throw ProblemException.invalid("accountIds", "Escolha pelo menos uma conta.");
		}
		Set<UUID> reserve = reserveAccounts.accountIds();
		for (UUID id : unique) {
			if (!directory.accountExists(id)) {
				throw ProblemException.invalid("accountIds", "Conta não encontrada.");
			}
			// The same money would count as reserve and as investment.
			if (reserve.contains(id)) {
				throw ProblemException.invalid("accountIds", "Esta conta é da sua reserva. Escolha outra para os investimentos.");
			}
		}
		List<UUID> used = investments.accountsOutside(unique);
		if (!used.isEmpty()) {
			String name = directory.accounts(used).get(0).name();
			throw ProblemException.invalid("accountIds", "A conta " + name + " tem investimentos e precisa continuar na lista.");
		}
		links.deleteAllLinks();
		links.saveAll(unique.stream().map(InvestmentAccount::new).toList());
		return respond(List.copyOf(unique));
	}

	/** Opens an account for investments, out of the Saldo Geral, next to the ones already there. */
	public InvestmentAccountResponse create(String name, String institution, String color) {
		if (name == null || name.isBlank()) {
			throw ProblemException.invalid("name", "Informe o nome da conta.");
		}
		UUID id = opening.openForInvestments(name.strip(), institution, color);
		links.save(new InvestmentAccount(id));
		return respond(List.of(id)).get(0);
	}

}
