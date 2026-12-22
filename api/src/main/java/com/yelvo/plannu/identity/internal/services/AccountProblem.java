package com.yelvo.plannu.identity.internal.services;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

/**
 * Errors of the account lifecycle, as problem+json with a machine-readable {@code code} (RFC 9457 extension member), like the
 * subscription_required of billing. The detail is the text the person reads.
 */
public final class AccountProblem extends ErrorResponseException {

	public static final String DELETION_SCHEDULED = "account_deletion_scheduled";
	public static final String PROTECTED = "account_protected";
	public static final String DELETING = "account_deleting";

	private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd/MM/yyyy");
	/** Brasília, the day the person sees. */
	private static final ZoneOffset BRASILIA = ZoneOffset.ofHours(-3);

	private AccountProblem(HttpStatus status, String title, String detail, String code) {
		super(status, problem(status, title, detail, code), null);
	}

	private static ProblemDetail problem(HttpStatus status, String title, String detail, String code) {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
		problem.setTitle(title);
		problem.setProperty("code", code);
		return problem;
	}

	/** 403: the account is waiting to be deleted, so nothing but reading it, exporting and restoring is allowed. */
	public static AccountProblem deletionScheduled(Instant deletionDate) {
		LocalDate day = deletionDate.atOffset(BRASILIA).toLocalDate();
		AccountProblem problem = new AccountProblem(HttpStatus.FORBIDDEN, "Account deletion scheduled",
			"Sua conta será excluída em " + DAY.format(day) + ". Restaure a conta para voltar a usar o Plannu.", DELETION_SCHEDULED);
		problem.getBody().setProperty("deletionDate", deletionDate.toString());
		return problem;
	}

	/** 403: this account may not be deleted (the owner's, the live demo's). */
	public static AccountProblem protectedAccount() {
		return new AccountProblem(HttpStatus.FORBIDDEN, "Account protected", "Esta conta não pode ser alterada nem excluída.", PROTECTED);
	}

	/** 409: the server already began deleting the account, so it can no longer be restored. */
	public static AccountProblem deleting() {
		return new AccountProblem(HttpStatus.CONFLICT, "Account being deleted",
			"A exclusão da conta já começou e não pode mais ser desfeita.", DELETING);
	}

}
