package com.yelvo.plannu.accounts.internal;

import com.yelvo.plannu.shared.web.ProblemException;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
class AccountService {

	private static final String NOT_FOUND = "Conta não encontrada.";

	private final AccountRepository accounts;

	AccountService(AccountRepository accounts) {
		this.accounts = accounts;
	}

	List<AccountResponse> list(boolean includeArchived) {
		return accounts.list(includeArchived).stream().map(AccountResponse::from).toList();
	}

	AccountResponse get(UUID id) {
		return AccountResponse.from(find(id));
	}

	AccountResponse create(AccountRequest request) {
		Account account = new Account(request.name().trim(), request.institution(), kindOf(request),
			request.color(), includeInTotalOf(request), accounts.nextPosition());
		return AccountResponse.from(accounts.save(account));
	}

	AccountResponse update(UUID id, AccountRequest request) {
		Account account = find(id);
		account.name = request.name().trim();
		account.institution = request.institution();
		account.kind = kindOf(request);
		account.color = request.color();
		account.includeInTotal = includeInTotalOf(request);
		return AccountResponse.from(account);
	}

	AccountResponse patch(UUID id, AccountPatchRequest request) {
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
		return AccountResponse.from(account);
	}

	void delete(UUID id) {
		Account account = find(id);
		// TODO(phase 3): refuse with 409 "Esta conta tem lançamentos. Arquive em vez de excluir." when any
		// transaction uses the account (account_id or to_account_id).
		// TODO(investments phase): refuse with 409 "Esta conta tem investimentos. Arquive em vez de excluir."
		// when an investment is held in it, and drop its investment_accounts row.
		// Cards paid by this account lose it by themselves (ON DELETE SET NULL on cards_payment_account_fk).
		accounts.delete(account);
	}

	/** True when the account exists in the current workspace (rows of other workspaces are invisible). */
	boolean exists(UUID id) {
		return accounts.existsById(id);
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
