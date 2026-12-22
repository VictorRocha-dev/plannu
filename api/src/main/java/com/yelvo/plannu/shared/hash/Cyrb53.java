package com.yelvo.plannu.shared.hash;

/**
 * cyrb53, a fast 53-bit string hash, as the web computed it: the keys of imported rows must stay the same after the
 * move to the API, or a file imported before would come in again. It works on UTF-16 code units, like JavaScript.
 */
public final class Cyrb53 {

	private Cyrb53() {
	}

	/** The hash in base 36. */
	public static String hash(String text, int seed) {
		int h1 = 0xdeadbeef ^ seed;
		int h2 = 0x41c6ce57 ^ seed;
		for (int i = 0; i < text.length(); i++) {
			int ch = text.charAt(i);
			h1 = imul(h1 ^ ch, 2654435761L);
			h2 = imul(h2 ^ ch, 1597334677L);
		}
		h1 = imul(h1 ^ (h1 >>> 16), 2246822507L) ^ imul(h2 ^ (h2 >>> 13), 3266489909L);
		h2 = imul(h2 ^ (h2 >>> 16), 2246822507L) ^ imul(h1 ^ (h1 >>> 13), 3266489909L);
		long value = 4294967296L * (2097151 & h2) + (h1 & 0xFFFFFFFFL);
		return Long.toString(value, 36);
	}

	/** Math.imul: the low 32 bits of the product. */
	private static int imul(int a, long b) {
		return (int) (a * (int) b);
	}

}
