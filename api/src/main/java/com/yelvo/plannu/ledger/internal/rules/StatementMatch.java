package com.yelvo.plannu.ledger.internal.rules;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiPredicate;

/**
 * What the app already knows about the lines of a statement: which ones it already has (duplicates) and which category
 * the person usually gives to that description. Port of web/src/domain/import/statement-match.ts. Pure, no I/O.
 */
public final class StatementMatch {

	/** A transaction of the same account or card, with its amount as seen from it (signed). */
	public record Existing(UUID id, LocalDate date, LocalDate purchaseDate, long amountCents, String description, String importKey) {
	}

	public enum Reason {
		KEY, SIMILAR
	}

	public record Duplicate(Reason reason, UUID transactionId) {
	}

	/** A past transaction with a category, newest first. */
	public record Categorized(String description, long amountCents, UUID categoryId) {
	}

	/**
	 * How many candidates of the same amount, inside the window of days, one row is compared with. A person has a handful;
	 * thousands of equal amounts on the same days is what makes rows times transactions a minute of work.
	 */
	static final int MAX_COMPARISONS_PER_ROW = 500;

	private StatementMatch() {
	}

	private static long daysApart(LocalDate a, LocalDate b) {
		return Math.abs(ChronoUnit.DAYS.between(a, b));
	}

	/**
	 * Marks the rows the app already has. First the ones imported before (same key); then a transaction with the same
	 * amount, a date (or purchase date) up to {@code days} apart and a similar description, the closest date first. Each
	 * existing transaction stands for one row only: two equal coffees in the file and one in the app leave one of them new.
	 */
	public static List<Duplicate> findDuplicates(List<Statements.Row> rows, List<Existing> existing, int days) {
		Set<UUID> used = new HashSet<>();
		Map<String, List<Existing>> byKey = new HashMap<>();
		for (Existing t : existing) {
			if (t.importKey() != null) {
				byKey.computeIfAbsent(t.importKey(), k -> new ArrayList<>()).add(t);
			}
		}
		List<Duplicate> out = new ArrayList<>();
		for (Statements.Row r : rows) {
			Existing hit = byKey.getOrDefault(r.importKey(), List.of()).stream().filter(t -> !used.contains(t.id())).findFirst().orElse(null);
			if (hit == null) {
				out.add(null);
				continue;
			}
			used.add(hit.id());
			out.add(new Duplicate(Reason.KEY, hit.id()));
		}
		// Only an existing transaction of the same amount can be the same row: they are laid out by amount (in the order they
		// came), and each description is read once, the first time it is compared.
		Map<Long, List<Integer>> byAmount = new HashMap<>();
		for (int j = 0; j < existing.size(); j++) {
			byAmount.computeIfAbsent(existing.get(j).amountCents(), k -> new ArrayList<>()).add(j);
		}
		Map<Integer, StatementText.Described> existingWords = new HashMap<>();
		for (int i = 0; i < rows.size(); i++) {
			if (out.get(i) != null) {
				continue;
			}
			Statements.Row r = rows.get(i);
			StatementText.Described rowWords = null;
			Existing best = null;
			long bestGap = 0;
			int compared = 0;
			for (int j : byAmount.getOrDefault(r.amountCents(), List.of())) {
				Existing t = existing.get(j);
				if (used.contains(t.id())) {
					continue;
				}
				long gap = Math.min(daysApart(t.date(), r.date()), daysApart(t.purchaseDate(), r.date()));
				if (gap > days) {
					continue;
				}
				if (++compared > MAX_COMPARISONS_PER_ROW) {
					break;
				}
				if (rowWords == null) {
					rowWords = StatementText.describe(r.description());
				}
				StatementText.Described theirs = existingWords.computeIfAbsent(j, k -> StatementText.describe(t.description()));
				if (!StatementText.similarDescriptions(theirs, rowWords)) {
					continue;
				}
				if (best == null || gap < bestGap) {
					best = t;
					bestGap = gap;
				}
			}
			if (best != null) {
				used.add(best.id());
				out.set(i, new Duplicate(Reason.SIMILAR, best.id()));
			}
		}
		return out;
	}

	private record Tally(int n, int order) {
	}

	private static List<String> keysOf(String description, boolean income) {
		List<String> words = StatementText.descriptionWords(description);
		String side = income ? "+" : "-";
		String key = StatementText.descriptionKey(description);
		return List.of(key.isEmpty() ? "" : side + key, !words.isEmpty() && words.get(0).length() >= 4 ? side + "~" + words.get(0) : "");
	}

	/**
	 * The category most used by past transactions of similar description (same first meaningful words) and the same
	 * direction (expense or income). Ties go to the newest. {@code allowed} keeps out archived or deleted categories and
	 * those of the other kind.
	 */
	public static List<UUID> suggestCategories(List<Statements.Row> rows, List<Categorized> history, BiPredicate<UUID, Boolean> allowed) {
		Map<String, Map<UUID, Tally>> tally = new HashMap<>();
		for (int order = 0; order < history.size(); order++) {
			Categorized h = history.get(order);
			if (h.amountCents() == 0) {
				continue;
			}
			for (String key : keysOf(h.description(), h.amountCents() > 0)) {
				if (key.isEmpty()) {
					continue;
				}
				Map<UUID, Tally> ids = tally.computeIfAbsent(key, k -> new HashMap<>());
				Tally current = ids.get(h.categoryId());
				ids.put(h.categoryId(), new Tally((current == null ? 0 : current.n()) + 1, current == null ? order : current.order()));
			}
		}
		List<UUID> out = new ArrayList<>();
		for (Statements.Row r : rows) {
			boolean income = r.amountCents() > 0;
			UUID found = null;
			for (String key : keysOf(r.description(), income)) {
				Map<UUID, Tally> ids = key.isEmpty() ? null : tally.get(key);
				if (ids == null) {
					continue;
				}
				found = ids.entrySet().stream().filter(e -> allowed.test(e.getKey(), income))
					.min(Comparator.<Map.Entry<UUID, Tally>>comparingInt(e -> -e.getValue().n()).thenComparingInt(e -> e.getValue().order()))
					.map(Map.Entry::getKey).orElse(null);
				if (found != null) {
					break;
				}
			}
			out.add(found);
		}
		return out;
	}

}
