package com.yelvo.plannu.mcp;

/**
 * One piece of the answer of plannu_overview, written by the module that owns the data (so the module list is not known here
 * and nobody depends on anybody else). Keep it small: the overview is what an assistant reads first, on every conversation.
 */
public interface OverviewSection {

	/** The key of the section in the answer, for example {@code accounts}. */
	String name();

	/** A compact, serializable summary: counts, totals in cents, and what is still to be set up. */
	Object read();

}
