package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.accounts.AccountRef;
import com.yelvo.plannu.accounts.CardRef;
import com.yelvo.plannu.catalog.CategoryLookup;
import com.yelvo.plannu.ledger.internal.dto.CsvMappingRequest;
import com.yelvo.plannu.ledger.internal.dto.StatementBatchResponse;
import com.yelvo.plannu.ledger.internal.dto.StatementCommitRequest;
import com.yelvo.plannu.ledger.internal.dto.StatementCommitResponse;
import com.yelvo.plannu.ledger.internal.dto.StatementPreviewResponse;
import com.yelvo.plannu.ledger.internal.entities.CsvPreset;
import com.yelvo.plannu.ledger.internal.entities.StatementImport;
import com.yelvo.plannu.ledger.internal.entities.StatementSource;
import com.yelvo.plannu.ledger.internal.entities.Transaction;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import com.yelvo.plannu.ledger.internal.repositories.CsvPresetRepository;
import com.yelvo.plannu.ledger.internal.repositories.StatementImportLock;
import com.yelvo.plannu.ledger.internal.repositories.StatementImportRepository;
import com.yelvo.plannu.ledger.internal.repositories.TransactionRepository;
import com.yelvo.plannu.ledger.internal.rules.CardCycle;
import com.yelvo.plannu.ledger.internal.rules.Invoices;
import com.yelvo.plannu.ledger.internal.rules.OfxParser;
import com.yelvo.plannu.ledger.internal.rules.StatementCsv;
import com.yelvo.plannu.ledger.internal.rules.StatementMatch;
import com.yelvo.plannu.ledger.internal.rules.StatementText;
import com.yelvo.plannu.ledger.internal.rules.Statements;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

/**
 * Statement import (OFX and CSV). The file is read and checked against what the app has (preview); the rows the person
 * keeps become transactions of one batch through the same creation path as the form (commit), and the batch can be
 * undone. Port of web/src/server/import/statements.ts. The file is untrusted: it is capped in size and rows, and only
 * read as text.
 */
@Service
@Transactional
public class StatementImportService {

	private static final int MAX_NAME = 200;
	private static final int KEY_CHUNK = 400;
	private static final int HISTORY = 20_000;
	private static final int MAX_INVALID = 50;
	private static final Pattern EXTENSION = Pattern.compile("\\.([a-z0-9]+)$", Pattern.CASE_INSENSITIVE);

	/** The account or the card the rows go to: exactly one of them. */
	public record Target(UUID accountId, UUID cardId) {

		boolean card() {
			return cardId != null;
		}

	}

	private final StatementImportRepository batches;
	private final CsvPresetRepository presets;
	private final TransactionRepository transactions;
	private final TransactionService transactionService;
	private final StatementImportLock lock;
	private final AccountDirectory accounts;
	private final CategoryLookup categories;
	private final ObjectMapper json;
	private final Clock clock;

	StatementImportService(StatementImportRepository batches, CsvPresetRepository presets, TransactionRepository transactions,
			TransactionService transactionService, StatementImportLock lock, AccountDirectory accounts, CategoryLookup categories, ObjectMapper json, Clock clock) {
		this.batches = batches;
		this.presets = presets;
		this.transactions = transactions;
		this.transactionService = transactionService;
		this.lock = lock;
		this.accounts = accounts;
		this.categories = categories;
		this.json = json;
		this.clock = clock;
	}

	/** Whether the target exists; card targets also give their cycle. */
	CardCycle checkTarget(Target target) {
		if ((target.accountId() == null) == (target.cardId() == null)) {
			throw ProblemException.invalid("Escolha a conta ou o cartão.");
		}
		if (target.accountId() != null) {
			if (!accounts.accountExists(target.accountId())) {
				throw ProblemException.invalid("accountId", "Conta não encontrada.");
			}
			return null;
		}
		CardRef card = accounts.findCard(target.cardId()).orElseThrow(() -> ProblemException.invalid("cardId", "Cartão não encontrado."));
		return new CardCycle(card.closingDay(), card.dueDay());
	}

	private static StatementSource sourceOf(String fileName, byte[] bytes) {
		java.util.regex.Matcher m = EXTENSION.matcher(fileName);
		String ext = m.find() ? m.group(1).toLowerCase(java.util.Locale.ROOT) : null;
		if ("ofx".equals(ext) || "qfx".equals(ext)) {
			return StatementSource.OFX;
		}
		if ("csv".equals(ext) || "txt".equals(ext)) {
			return OfxParser.isOfx(bytes) ? StatementSource.OFX : StatementSource.CSV;
		}
		if (OfxParser.isOfx(bytes)) {
			return StatementSource.OFX;
		}
		throw ProblemException.invalid("Use um arquivo .ofx ou .csv.");
	}

	static String cleanName(String name) {
		String clean = name == null ? "" : name.replaceAll("[\\\\/]", "_").strip();
		clean = clean.length() > MAX_NAME ? clean.substring(0, MAX_NAME) : clean;
		return clean.isEmpty() ? "extrato" : clean;
	}

	/** The columns kept for the account or card, when they are still valid. */
	@Transactional(readOnly = true)
	public Optional<CsvMappingRequest> csvPreset(Target target) {
		checkTarget(target);
		Optional<CsvPreset> row = target.accountId() != null ? presets.findByAccountId(target.accountId()) : presets.findByCardId(target.cardId());
		return row.flatMap(p -> {
			try {
				CsvMappingRequest mapping = json.readValue(p.mapping, CsvMappingRequest.class);
				return StatementCsv.mappingProblem(mapping.toMapping(), 1000) == null ? Optional.of(mapping) : Optional.empty();
			}
			catch (JacksonException e) {
				return Optional.empty();
			}
		});
	}

	/** Reads the file and tells, row by row, what is new, what the app already has and which category it would give. */
	@Transactional(readOnly = true)
	public StatementPreviewResponse preview(Target target, String fileName, byte[] bytes, StatementCsv.Mapping mapping) {
		CardCycle cycle = checkTarget(target);
		if (bytes.length == 0) {
			throw ProblemException.invalid("O arquivo está vazio.");
		}
		if (bytes.length > Statements.MAX_BYTES) {
			throw ProblemException.tooLarge("O arquivo passa de 5 MB. Exporte um período menor.");
		}
		String name = cleanName(fileName);
		StatementSource source = sourceOf(name, bytes);
		List<String> warnings = new ArrayList<>();
		List<Statements.Line> lines;
		int skipped;
		List<StatementPreviewResponse.Invalid> invalid = new ArrayList<>();
		StatementText.Encoding encoding;
		OfxParser.Kind kind = null;

		if (source == StatementSource.OFX) {
			OfxParser.Statement ofx;
			try {
				ofx = OfxParser.parse(bytes);
			}
			catch (OfxParser.OfxException e) {
				throw ProblemException.invalid(e.getMessage());
			}
			lines = ofx.lines();
			skipped = ofx.skipped();
			encoding = ofx.encoding();
			kind = ofx.kind();
			if (ofx.kind() == OfxParser.Kind.CARD && !target.card()) {
				warnings.add("Este OFX é de cartão de crédito, e o destino escolhido é uma conta.");
			}
			if (ofx.kind() == OfxParser.Kind.BANK && target.card()) {
				warnings.add("Este OFX é de conta, e o destino escolhido é um cartão.");
			}
			if (ofx.currency() != null && !ofx.currency().equalsIgnoreCase("BRL")) {
				warnings.add("O arquivo está em " + ofx.currency().toUpperCase(java.util.Locale.ROOT) + "; os valores entram como reais.");
			}
		}
		else {
			if (mapping == null) {
				throw ProblemException.invalid("Escolha as colunas do arquivo.");
			}
			StatementCsv.Table csv = StatementCsv.read(bytes, mapping.delimiter());
			String problem = StatementCsv.mappingProblem(mapping, StatementCsv.width(csv.rows()));
			if (problem != null) {
				throw ProblemException.invalid(problem);
			}
			StatementCsv.Result result = StatementCsv.apply(csv.rows(), mapping);
			lines = result.lines();
			skipped = result.skipped();
			result.invalid().stream().limit(MAX_INVALID).forEach(i -> invalid.add(new StatementPreviewResponse.Invalid(i.line(), i.reason())));
			if (!result.invalid().isEmpty()) {
				int n = result.invalid().size();
				warnings.add(n + (n == 1 ? " linha não pôde ser lida e ficou" : " linhas não puderam ser lidas e ficaram") + " de fora.");
			}
			encoding = csv.encoding();
		}

		if (lines.isEmpty()) {
			throw ProblemException.invalid("Nenhum lançamento encontrado no arquivo.");
		}
		if (lines.size() > Statements.MAX_ROWS) {
			throw ProblemException.invalid("O arquivo tem mais de 5.000 lançamentos. Exporte um período menor.");
		}

		List<Statements.Row> keyed = Statements.keyLines(lines, target.card());
		List<StatementMatch.Duplicate> duplicates = StatementMatch.findDuplicates(keyed, existingFor(target, keyed), 2);
		List<StatementMatch.Categorized> history = transactions.categorizedHistory(PageRequest.of(0, HISTORY)).stream()
			.map(r -> new StatementMatch.Categorized((String) r[0], ((Number) r[1]).longValue(), (UUID) r[2])).toList();
		Set<UUID> incomeIds = categories.activeIds(true);
		Set<UUID> expenseIds = categories.activeIds(false);
		List<UUID> suggested = StatementMatch.suggestCategories(keyed, history, (id, income) -> (income ? incomeIds : expenseIds).contains(id));

		List<StatementPreviewResponse.Row> rows = new ArrayList<>();
		for (int i = 0; i < keyed.size(); i++) {
			Statements.Row r = keyed.get(i);
			StatementMatch.Duplicate d = duplicates.get(i);
			rows.add(new StatementPreviewResponse.Row(r.line(), r.date(), r.description(), r.amountCents(), r.importKey(),
				r.installment() == null ? null : new StatementPreviewResponse.Installment(r.installment().number(), r.installment().total()),
				r.cardPayment(), d == null ? null : new StatementPreviewResponse.Duplicate(d.reason(), d.transactionId()),
				r.cardPayment() ? null : suggested.get(i)));
		}
		return new StatementPreviewResponse(source, name, encoding, kind, warnings, rows, skipped, invalid,
			cycle == null ? null : invoiceChoice(keyed, cycle));
	}

	/** Transactions of the target near the file's dates (and every one imported with one of its keys), as seen from the target. */
	List<StatementMatch.Existing> existingFor(Target target, List<Statements.Row> rows) {
		if (rows.isEmpty()) {
			return List.of();
		}
		LocalDate first = rows.stream().map(Statements.Row::date).min(LocalDate::compareTo).orElseThrow().minusDays(3);
		LocalDate last = rows.stream().map(Statements.Row::date).max(LocalDate::compareTo).orElseThrow().plusDays(3);
		List<Transaction> near = new ArrayList<>(target.card() ? transactions.ofCardNear(target.cardId(), first, last)
			: transactions.ofAccountNear(target.accountId(), first, last));
		Set<UUID> seen = near.stream().map(t -> t.id).collect(Collectors.toCollection(HashSet::new));
		List<String> keys = rows.stream().map(Statements.Row::importKey).toList();
		for (int i = 0; i < keys.size(); i += KEY_CHUNK) {
			List<String> chunk = keys.subList(i, Math.min(keys.size(), i + KEY_CHUNK));
			for (Transaction t : target.card() ? transactions.ofCardWithKeys(target.cardId(), chunk)
				: transactions.ofAccountWithKeys(target.accountId(), chunk)) {
				if (seen.add(t.id)) {
					near.add(t);
				}
			}
		}
		return near.stream().map(t -> new StatementMatch.Existing(t.id, t.date, t.purchaseDate == null ? t.date : t.purchaseDate,
			seenFrom(t, target), t.description, t.importKey)).toList();
	}

	/** The amount as the account or card sees it: a transfer out of the account, and a bill payment, are seen the other way. */
	private static long seenFrom(Transaction t, Target target) {
		if (target.card()) {
			return t.type == TransactionType.INVOICE_PAYMENT ? -t.amountCents : t.amountCents;
		}
		return t.type == TransactionType.TRANSFER && target.accountId().equals(t.accountId) ? -t.amountCents : t.amountCents;
	}

	/**
	 * The bill of a card statement. A file that covers one bill (purchases within about 5 weeks, older installments aside)
	 * goes whole to the latest bill of its dates; a longer one follows the date of each purchase.
	 */
	private static StatementPreviewResponse.Invoice invoiceChoice(List<Statements.Row> rows, CardCycle cycle) {
		List<Statements.Row> purchases = rows.stream().filter(r -> !r.cardPayment()).toList();
		TreeSet<YearMonth> months = purchases.stream().map(r -> Invoices.monthFor(r.date(), cycle)).collect(Collectors.toCollection(TreeSet::new));
		List<LocalDate> own = purchases.stream().filter(r -> r.installment() == null || r.installment().number() == 1).map(Statements.Row::date)
			.sorted().toList();
		long span = own.isEmpty() ? 0 : ChronoUnit.DAYS.between(own.get(0), own.get(own.size() - 1));
		YearMonth latest = months.isEmpty() ? null : months.last();
		return new StatementPreviewResponse.Invoice(span <= 35 && latest != null ? latest.toString() : null, months.stream().map(YearMonth::toString).toList());
	}

	/**
	 * Creates the kept rows as transactions of one batch. Rows dated up to today are paid. Commits to the same account or
	 * card take turns, and the keys are checked again inside the turn: a double submit finds the first one's rows and is
	 * refused instead of importing the statement twice.
	 */
	public StatementCommitResponse commit(StatementCommitRequest in) {
		Target target = new Target(in.accountId(), in.cardId());
		// The account or card, and its cycle, are checked once for every row.
		CardCycle cycle = checkTarget(target);
		String invoice = target.card() ? in.invoiceMonth() : null;
		Set<UUID> incomeIds = categories.activeIds(true);
		Set<UUID> expenseIds = categories.activeIds(false);
		Set<String> keys = new HashSet<>();
		record Clean(String key, LocalDate date, String description, long amountCents, UUID categoryId, StatementMatch.Reason kept) {
		}
		List<Clean> rows = new ArrayList<>();
		for (int i = 0; i < in.rows().size(); i++) {
			StatementCommitRequest.Row r = in.rows().get(i);
			String at = "Linha " + (i + 1) + ": ";
			if (!keys.add(r.importKey())) {
				throw ProblemException.invalid(at + "lançamento repetido.");
			}
			if (r.date().getYear() < 1990 || r.date().getYear() > 2100) {
				throw ProblemException.invalid(at + "data inválida.");
			}
			String description = StatementText.cleanDescription(r.description());
			if (description.isEmpty()) {
				throw ProblemException.invalid(at + "informe uma descrição.");
			}
			if (r.amountCents() == 0) {
				throw ProblemException.invalid(at + "valor inválido.");
			}
			if (r.categoryId() != null && !(r.amountCents() > 0 ? incomeIds : expenseIds).contains(r.categoryId())) {
				throw ProblemException.invalid(at + "categoria inválida.");
			}
			rows.add(new Clean(r.importKey(), r.date(), description, r.amountCents(), r.categoryId(), r.keptDuplicate()));
		}
		if (in.mapping() != null) {
			String problem = StatementCsv.mappingProblem(in.mapping().toMapping(), 1000);
			if (in.source() != StatementSource.CSV || problem != null) {
				throw ProblemException.invalid(problem != null ? problem : "Colunas inválidas.");
			}
		}

		lock.acquire(target.card() ? target.cardId() : target.accountId());
		if (alreadyImported(target, rows.stream().map(r -> new KeyedRow(r.key(), r.kept())).toList())) {
			throw ProblemException.conflict("Este extrato já foi importado nesta " + (target.card() ? "fatura." : "conta."));
		}
		StatementImport batch = persist(target, cycle, invoice, in.source(), in.fileName(),
			rows.stream().map(r -> new NewRow(r.key(), r.date(), r.description(), r.amountCents(), r.categoryId())).toList());
		if (in.mapping() != null && in.source() == StatementSource.CSV) {
			keepPreset(target, in.mapping());
		}
		return new StatementCommitResponse(batch.id, rows.size());
	}

	/** A row ready to become a transaction of a batch: cleaned, keyed and checked. */
	record NewRow(String key, LocalDate date, String description, long amountCents, UUID categoryId) {
	}

	/**
	 * Saves a batch and its transactions. Rows dated up to today are paid; a card purchase is paid by the bill and goes to the
	 * chosen bill, or to the one of its own date. The one way rows enter, whether they came from a file or from the assistant.
	 */
	StatementImport persist(Target target, CardCycle cycle, String invoice, StatementSource source, String fileName, List<NewRow> rows) {
		StatementImport batch = batches.saveAndFlush(new StatementImport(source, cleanName(fileName), target.accountId(), target.cardId()));
		LocalDate today = LocalDate.now(clock);
		List<Transaction> created = new ArrayList<>(rows.size());
		for (NewRow r : rows) {
			Transaction t = new Transaction(r.amountCents() < 0 ? TransactionType.EXPENSE : TransactionType.INCOME, r.description(),
				r.amountCents(), r.date());
			t.purchaseDate = r.date();
			t.accountId = target.accountId();
			t.cardId = target.cardId();
			t.paid = cycle != null || !r.date().isAfter(today);
			t.invoiceMonth = cycle == null ? null : invoice != null ? invoice : Invoices.monthFor(r.date(), cycle).toString();
			t.categoryId = r.categoryId();
			t.importBatchId = batch.id;
			t.importKey = r.key();
			created.add(t);
		}
		transactions.saveAll(created);
		return batch;
	}

	private record KeyedRow(String key, StatementMatch.Reason kept) {
	}

	/**
	 * Whether the request is the same statement sent again: every row is already on the account or card. A row counts as
	 * already there when its key is (one copy), unless the person kept it as a duplicate on purpose:
	 * <ul>
	 * <li>kept as {@code KEY} (the key was on the account when previewed): the copy they asked for is a second one with that
	 * key, so it is there once the key appears twice;</li>
	 * <li>kept as {@code SIMILAR} (a similar entry, with another key): its key was new, so one copy is the one they asked for.</li>
	 * </ul>
	 * This is read inside the lock of the target, so of two equal requests the second finds what the first wrote. A row kept
	 * as KEY cannot be added a third time: the key already stands twice.
	 */
	private boolean alreadyImported(Target target, List<KeyedRow> rows) {
		List<String> all = rows.stream().map(KeyedRow::key).toList();
		Map<String, Integer> copies = new HashMap<>();
		for (int i = 0; i < all.size(); i += KEY_CHUNK) {
			List<String> chunk = all.subList(i, Math.min(all.size(), i + KEY_CHUNK));
			(target.card() ? transactions.importedKeysOfCard(target.cardId(), chunk)
				: transactions.importedKeysOfAccount(target.accountId(), chunk)).forEach(key -> copies.merge(key, 1, Integer::sum));
		}
		return rows.stream().allMatch(r -> copies.getOrDefault(r.key(), 0) >= (r.kept() == StatementMatch.Reason.KEY ? 2 : 1));
	}

	private void keepPreset(Target target, CsvMappingRequest mapping) {
		String text = json.writeValueAsString(mapping);
		CsvPreset preset = (target.accountId() != null ? presets.findByAccountId(target.accountId()) : presets.findByCardId(target.cardId()))
			.orElseGet(() -> new CsvPreset(target.accountId(), target.cardId(), text));
		preset.mapping = text;
		presets.save(preset);
	}

	/** Removes the transactions of a batch, and the batch. Refused when one of them was linked to an investment since. */
	public int undo(UUID id) {
		StatementImport batch = batches.findById(id).orElseThrow(() -> ProblemException.notFound("Importação não encontrada."));
		List<Transaction> rows = transactions.ofImport(batch.id);
		if (rows.stream().anyMatch(t -> t.investmentMoveId != null)) {
			throw ProblemException.conflict("Um lançamento desta importação foi ligado a um investimento. Remova o movimento em Investimentos antes de desfazer.");
		}
		transactionService.removeImported(rows);
		batches.delete(batch);
		return rows.size();
	}

	/** Statement imports, newest first, with what is left of each. */
	@Transactional(readOnly = true)
	public List<StatementBatchResponse> list(int limit) {
		List<StatementImport> found = batches.newest(PageRequest.of(0, limit));
		if (found.isEmpty()) {
			return List.of();
		}
		Map<UUID, Object[]> totals = new HashMap<>();
		transactions.importTotals(found.stream().map(b -> b.id).toList()).forEach(r -> totals.put((UUID) r[0], r));
		Map<UUID, String> accountNames = accounts.accounts(found.stream().map(b -> b.accountId).filter(a -> a != null).toList()).stream()
			.collect(Collectors.toMap(AccountRef::id, AccountRef::name));
		return found.stream().map(b -> {
			Object[] t = totals.get(b.id);
			String origin = b.accountId != null ? accountNames.get(b.accountId)
				: b.cardId == null ? null : accounts.findCard(b.cardId).map(CardRef::name).orElse(null);
			return new StatementBatchResponse(b.id, b.source, b.fileName, b.accountId, b.cardId, origin, b.createdAt,
				t == null ? 0 : ((Number) t[1]).intValue(), t == null ? 0 : ((Number) t[2]).longValue(), t == null ? 0 : ((Number) t[3]).longValue(),
				t == null ? null : (LocalDate) t[4], t == null ? null : (LocalDate) t[5]);
		}).toList();
	}

}
