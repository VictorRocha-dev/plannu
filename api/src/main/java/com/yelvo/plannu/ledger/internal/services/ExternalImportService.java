package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.catalog.CategoryLookup;
import com.yelvo.plannu.ledger.internal.entities.StatementImport;
import com.yelvo.plannu.ledger.internal.entities.StatementSource;
import com.yelvo.plannu.ledger.internal.repositories.StatementImportLock;
import com.yelvo.plannu.ledger.internal.rules.CardCycle;
import com.yelvo.plannu.ledger.internal.rules.StatementMatch;
import com.yelvo.plannu.ledger.internal.rules.StatementText;
import com.yelvo.plannu.ledger.internal.rules.Statements;
import com.yelvo.plannu.shared.web.FieldProblem;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Imports transactions that another system already knows by an id of its own (an Open Finance connector that an assistant reads
 * from): idempotent by that id. It is the statement import of a file with the id as the import key ("f:" + id), so what the
 * preview and the commit of a file know about duplicates holds here too, and the batch can be undone the same way.
 * <ul>
 * <li>a row whose id is already on the account or card is <b>skipped</b>: calling again with the same rows creates nothing;</li>
 * <li>a row with no known id but the same amount, a date within two days and a similar description as something already
 * there is a <b>possible duplicate</b>: not created unless the caller confirms its id in {@code confirmedIds};</li>
 * <li>the rest is created, all or nothing, as one batch (source CSV, named after the caller's label).</li>
 * </ul>
 * Everything in a row comes from outside and is untrusted: it is cleaned like a file, never executed or interpreted.
 */
@Service
@Transactional
public class ExternalImportService {

	public static final int MAX_ROWS = 200;
	public static final int MAX_ID = 120;

	/** One transaction as the other system knows it. Amount is signed: expenses negative. */
	public record Row(String externalId, LocalDate date, String description, Long amountCents, UUID categoryId) {
	}

	public record Skipped(String externalId, UUID transactionId) {
	}

	public record PossibleDuplicate(String externalId, UUID similarTransactionId, LocalDate date, String description, long amountCents) {
	}

	/**
	 * @param batchId the batch to undo with statements_undo; null when nothing was written (dry run, or nothing new)
	 * @param createdExternalIds the ids created (or, in a dry run, the ones that would be)
	 */
	public record Result(UUID batchId, boolean dryRun, int createdCount, int skippedCount, int possibleDuplicateCount,
			List<String> createdExternalIds, List<Skipped> skipped, List<PossibleDuplicate> possibleDuplicates) {
	}

	private final StatementImportService imports;
	private final StatementImportLock lock;
	private final CategoryLookup categories;

	ExternalImportService(StatementImportService imports, StatementImportLock lock, CategoryLookup categories) {
		this.imports = imports;
		this.lock = lock;
		this.categories = categories;
	}

	public Result importRows(StatementImportService.Target target, String invoiceMonth, String label, List<Row> rows,
			Set<String> confirmedIds, boolean dryRun) {
		CardCycle cycle = imports.checkTarget(target);
		List<Clean> clean = clean(rows);
		if (!dryRun) {
			// Two equal calls take turns: the second one finds what the first wrote and skips all of it.
			lock.acquire(target.card() ? target.cardId() : target.accountId());
		}
		List<Statements.Row> keyed = new ArrayList<>(clean.size());
		for (int i = 0; i < clean.size(); i++) {
			Clean r = clean.get(i);
			keyed.add(new Statements.Row(i + 1, r.date(), r.description(), r.amountCents(), r.externalId(), "f:" + r.externalId(), null, false));
		}
		List<StatementMatch.Duplicate> found = StatementMatch.findDuplicates(keyed, imports.existingFor(target, keyed), 2);

		List<StatementImportService.NewRow> toCreate = new ArrayList<>();
		List<String> createdIds = new ArrayList<>();
		List<Skipped> skipped = new ArrayList<>();
		List<PossibleDuplicate> possible = new ArrayList<>();
		for (int i = 0; i < clean.size(); i++) {
			Clean r = clean.get(i);
			StatementMatch.Duplicate duplicate = found.get(i);
			if (duplicate != null && duplicate.reason() == StatementMatch.Reason.KEY) {
				skipped.add(new Skipped(r.externalId(), duplicate.transactionId()));
			}
			else if (duplicate != null && !confirmedIds.contains(r.externalId())) {
				possible.add(new PossibleDuplicate(r.externalId(), duplicate.transactionId(), r.date(), r.description(), r.amountCents()));
			}
			else {
				toCreate.add(new StatementImportService.NewRow("f:" + r.externalId(), r.date(), r.description(), r.amountCents(), r.categoryId()));
				createdIds.add(r.externalId());
			}
		}
		UUID batchId = null;
		if (!dryRun && !toCreate.isEmpty()) {
			String invoice = target.card() ? invoiceMonth : null;
			StatementImport batch = imports.persist(target, cycle, invoice, StatementSource.CSV, "Assistente de IA: " + label, toCreate);
			batchId = batch.id;
		}
		return new Result(batchId, dryRun, createdIds.size(), skipped.size(), possible.size(), createdIds, skipped, possible);
	}

	private record Clean(String externalId, LocalDate date, String description, long amountCents, UUID categoryId) {
	}

	/** Checks every row and answers all the wrong ones at once, so the caller fixes them in one go. */
	private List<Clean> clean(List<Row> rows) {
		Set<UUID> incomeIds = categories.activeIds(true);
		Set<UUID> expenseIds = categories.activeIds(false);
		Set<String> ids = new HashSet<>();
		List<FieldProblem> problems = new ArrayList<>();
		List<Clean> clean = new ArrayList<>(rows.size());
		for (int i = 0; i < rows.size(); i++) {
			Row r = rows.get(i);
			String at = "rows[" + i + "].";
			String id = r.externalId() == null ? "" : r.externalId().strip();
			if (id.isEmpty() || id.length() > MAX_ID) {
				problems.add(new FieldProblem(at + "externalId", "Identificação inválida."));
			}
			else if (!ids.add(id)) {
				problems.add(new FieldProblem(at + "externalId", "Lançamento repetido."));
			}
			if (r.date() == null || r.date().getYear() < 1990 || r.date().getYear() > 2100) {
				problems.add(new FieldProblem(at + "date", "Data inválida."));
			}
			String description = r.description() == null ? "" : StatementText.cleanDescription(r.description());
			if (description.isEmpty()) {
				problems.add(new FieldProblem(at + "description", "Informe uma descrição."));
			}
			if (r.amountCents() == null || r.amountCents() == 0 || Math.abs(r.amountCents()) > 100_000_000_000L) {
				problems.add(new FieldProblem(at + "amountCents", "Valor inválido."));
			}
			else if (r.categoryId() != null && !(r.amountCents() > 0 ? incomeIds : expenseIds).contains(r.categoryId())) {
				problems.add(new FieldProblem(at + "categoryId", "Categoria inválida."));
			}
			if (problems.isEmpty()) {
				clean.add(new Clean(id, r.date(), description, r.amountCents(), r.categoryId()));
			}
		}
		if (!problems.isEmpty()) {
			throw ProblemException.invalid(problems);
		}
		return clean;
	}

}
