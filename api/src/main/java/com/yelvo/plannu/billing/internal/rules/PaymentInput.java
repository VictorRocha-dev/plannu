package com.yelvo.plannu.billing.internal.rules;

import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.internal.dto.SubscribeRequest;
import com.yelvo.plannu.billing.internal.providers.PaymentGateway;
import com.yelvo.plannu.shared.web.FieldProblem;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;

/**
 * Checks what the payment screen sent and turns it into what Asaas wants: digits only, a four digit year, nothing missing.
 * Messages are the ones the person reads, and say which field is wrong; they never repeat what was typed.
 */
public final class PaymentInput {

	/** Holder and card for the gateway; the card is null unless the method is a card. */
	public record Checked(PaymentGateway.HolderInput holder, PaymentGateway.CardInput card) {

		@Override
		public String toString() {
			return "Checked[***]";
		}

	}

	private PaymentInput() {
	}

	/**
	 * @param needCpf whether the CPF must be valid now (the first time, or for any card); false when Asaas already has it
	 * @param email the e-mail of the account
	 */
	public static Checked check(PaymentMethod method, SubscribeRequest.Holder holder, SubscribeRequest.Card card, boolean needCpf,
			String email, YearMonth now) {
		List<FieldProblem> errors = new ArrayList<>();
		String name = holder == null || holder.name() == null ? "" : holder.name().strip();
		if (name.isEmpty() || name.length() > 100) {
			errors.add(new FieldProblem("holder.name", "Informe o nome completo de quem paga."));
		}
		String cpf = holder == null ? "" : Cpf.digits(holder.cpf());
		if ((needCpf || method == PaymentMethod.CREDIT_CARD || !cpf.isEmpty()) && !Cpf.isValid(cpf)) {
			errors.add(new FieldProblem("holder.cpf", "Informe um CPF válido."));
		}
		if (method != PaymentMethod.CREDIT_CARD) {
			fail(errors);
			return new Checked(new PaymentGateway.HolderInput(name, email, cpf, null, null, null), null);
		}
		String phone = digits(holder.phone());
		if (phone.length() < 10 || phone.length() > 11) {
			errors.add(new FieldProblem("holder.phone", "Informe o telefone com DDD."));
		}
		String postalCode = digits(holder.postalCode());
		if (postalCode.length() != 8) {
			errors.add(new FieldProblem("holder.postalCode", "Informe o CEP com 8 números."));
		}
		String number = holder.addressNumber() == null ? "" : holder.addressNumber().strip();
		if (number.isEmpty() || number.length() > 10) {
			errors.add(new FieldProblem("holder.addressNumber", "Informe o número do endereço."));
		}
		if (card == null) {
			errors.add(new FieldProblem("card", "Informe os dados do cartão."));
			fail(errors);
		}
		String holderName = card.holderName() == null ? "" : card.holderName().strip();
		if (holderName.isEmpty() || holderName.length() > 100) {
			errors.add(new FieldProblem("card.holderName", "Informe o nome como está no cartão."));
		}
		String digits = digits(card.number());
		if (digits.length() < 13 || digits.length() > 19) {
			errors.add(new FieldProblem("card.number", "Confira o número do cartão."));
		}
		String month = digits(card.expiryMonth());
		String year = digits(card.expiryYear());
		boolean dateOk = false;
		if (!month.isEmpty() && month.length() <= 2 && (year.length() == 2 || year.length() == 4)) {
			int m = Integer.parseInt(month);
			int y = year.length() == 2 ? 2000 + Integer.parseInt(year) : Integer.parseInt(year);
			dateOk = m >= 1 && m <= 12 && !YearMonth.of(y, m).isBefore(now);
			month = String.format("%02d", m);
			year = String.valueOf(y);
		}
		if (!dateOk) {
			errors.add(new FieldProblem("card.expiryMonth", "Confira a validade do cartão."));
		}
		String cvv = digits(card.cvv());
		if (cvv.length() < 3 || cvv.length() > 4) {
			errors.add(new FieldProblem("card.cvv", "Confira o código de segurança."));
		}
		fail(errors);
		return new Checked(new PaymentGateway.HolderInput(name, email, cpf, postalCode, number, phone),
			new PaymentGateway.CardInput(holderName, digits, month, year, cvv));
	}

	private static void fail(List<FieldProblem> errors) {
		if (!errors.isEmpty()) {
			throw ProblemException.invalid(errors);
		}
	}

	private static String digits(String text) {
		return text == null ? "" : text.replaceAll("\\D", "");
	}

}
