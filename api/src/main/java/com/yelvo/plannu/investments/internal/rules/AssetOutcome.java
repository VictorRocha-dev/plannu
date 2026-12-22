package com.yelvo.plannu.investments.internal.rules;

import java.util.List;
import java.util.Map;

/**
 * The result of an asset with the rows chosen, in the order they will be saved.
 *
 * @param quantity what is held after the import, counting what was already there
 * @param averagePrice per unit, in reais; null for renda fixa or nothing held
 * @param dividendsCents proventos of the selected rows
 * @param count selected moves that will be saved (adjusts change quantities and are not saved)
 * @param order selected rows in the order they are saved
 * @param factors factor of each split or bonus applied
 * @param problems selected rows that cannot go in, and why, in the order they were found
 */
public record AssetOutcome(double quantity, long costCents, Double averagePrice, long dividendsCents, int count,
		List<Step> order, Map<String, Double> factors, Map<String, String> problems) {

	/** A row to save: the quantity to save (after splits) and whether a sell takes everything. */
	public record Step(String key, Double quantity, boolean closes) {
	}

}
