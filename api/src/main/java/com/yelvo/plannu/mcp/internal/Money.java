package com.yelvo.plannu.mcp.internal;

/**
 * Cents as the person reads them: {@code R$ 1.234,56}, {@code -R$ 12,00}. Done by hand so the text never depends on the
 * locale data of the JVM.
 */
final class Money {

	private Money() {
	}

	static String format(long cents) {
		long abs = Math.abs(cents);
		String integer = Long.toString(abs / 100);
		StringBuilder grouped = new StringBuilder();
		for (int i = 0; i < integer.length(); i++) {
			if (i > 0 && (integer.length() - i) % 3 == 0) {
				grouped.append('.');
			}
			grouped.append(integer.charAt(i));
		}
		return (cents < 0 ? "-" : "") + "R$ " + grouped + "," + String.format("%02d", abs % 100);
	}

}
