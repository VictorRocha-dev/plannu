package com.yelvo.plannu.billing.internal.rules;

/**
 * The CPF of the payer: Asaas needs it to charge. Checked here and sent only to Asaas; the app keeps the Asaas customer
 * id and never the number. Port of web/src/features/billing/cpf.ts.
 */
public final class Cpf {

	private Cpf() {
	}

	public static String digits(String value) {
		return value == null ? "" : value.replaceAll("\\D", "");
	}

	/** The two check digits match and the number is not one digit repeated (000.000.000-00 passes the math). */
	public static boolean isValid(String value) {
		String d = digits(value);
		if (d.length() != 11 || d.chars().distinct().count() == 1) {
			return false;
		}
		return checkDigit(d, 9, 10) == d.charAt(9) - '0' && checkDigit(d, 10, 11) == d.charAt(10) - '0';
	}

	private static int checkDigit(String digits, int length, int weightStart) {
		int sum = 0;
		for (int i = 0; i < length; i++) {
			sum += (digits.charAt(i) - '0') * (weightStart - i);
		}
		int rest = (sum * 10) % 11;
		return rest == 10 ? 0 : rest;
	}

}
