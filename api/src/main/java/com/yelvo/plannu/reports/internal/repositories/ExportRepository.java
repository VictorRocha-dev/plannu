package com.yelvo.plannu.reports.internal.repositories;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Read-only SQL of the exports. Row Level Security keeps every query inside the workspace of the request.
 */
@Repository
public class ExportRepository {

	/**
	 * A line of the transactions CSV; the texts are what the person sees.
	 *
	 * @param type the stored type (EXPENSE, INCOME, TRANSFER, ADJUSTMENT, INVOICE_PAYMENT)
	 */
	public record CsvRow(String date, String purchaseDate, String description, long amountCents, String type,
			boolean paid, String account, String toAccount, String card, String invoice, String category, String tags,
			String installment, String notes) {
	}

	/** An attached file: where it lives in the file store and what to call it in the archive. */
	public record AttachmentFile(UUID id, UUID transactionId, String name, String storageKey) {
	}

	/**
	 * Rows the driver brings at a time. Without it PostgreSQL's driver reads the whole result before the first row is handed
	 * over, and a workspace with a million transactions would be held in memory to be written out one by one.
	 */
	static final int FETCH_SIZE = 500;

	private final JdbcClient jdbc;

	ExportRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Every transaction, oldest first, handed to {@code each} one at a time. */
	public void transactions(Consumer<CsvRow> each) {
		jdbc.sql("""
				SELECT t.date::text AS date, t.purchase_date::text AS purchase_date, t.description, t.amount_cents, t.type,
				       t.paid, a.name AS account, d.name AS to_account, c.name AS card, t.invoice_month,
				       COALESCE(p.name || ' > ', '') || g.name AS category,
				       (SELECT string_agg(x.name, ', ' ORDER BY x.id) FROM transaction_tags tt
				        JOIN tags x ON x.id = tt.tag_id WHERE tt.transaction_id = t.id) AS tags,
				       CASE WHEN t.installment_total IS NOT NULL
				            THEN t.installment_number::text || '/' || t.installment_total::text END AS installment,
				       t.notes
				FROM transactions t
				LEFT JOIN accounts a ON a.id = t.account_id LEFT JOIN accounts d ON d.id = t.to_account_id
				LEFT JOIN cards c ON c.id = t.card_id LEFT JOIN categories g ON g.id = t.category_id
				LEFT JOIN categories p ON p.id = g.parent_id
				ORDER BY t.date, t.id
				""")
			.withFetchSize(FETCH_SIZE)
			.query((RowCallbackHandler) rs -> each.accept(csvRow(rs)));
	}

	/** The rows of a table of the workspace as JSON texts, one per row, in the given order. */
	public void rows(ExportTable table, Consumer<String> each) {
		// The names come from the fixed list of ExportTable, never from a request.
		jdbc.sql("SELECT (" + table.expression() + ")::text FROM " + table.name() + " t ORDER BY " + table.orderBy())
			.withFetchSize(FETCH_SIZE)
			.query((RowCallbackHandler) rs -> each.accept(rs.getString(1)));
	}

	public List<AttachmentFile> attachments() {
		return jdbc.sql("SELECT id, transaction_id, name, storage_key FROM attachments ORDER BY id")
			.query((rs, n) -> new AttachmentFile(rs.getObject("id", UUID.class), rs.getObject("transaction_id", UUID.class),
				rs.getString("name"), rs.getString("storage_key")))
			.list();
	}

	/** Tables that carry a workspace_id column, to check that the export lists every one of them (or leaves it out on purpose). */
	public Set<String> tenantTables() {
		return Set.copyOf(jdbc.sql("""
				SELECT table_name FROM information_schema.columns
				WHERE table_schema = current_schema() AND column_name = 'workspace_id'
				""").query(String.class).list());
	}

	private static CsvRow csvRow(ResultSet rs) throws SQLException {
		return new CsvRow(rs.getString("date"), rs.getString("purchase_date"), rs.getString("description"),
			rs.getLong("amount_cents"), rs.getString("type"), rs.getBoolean("paid"), rs.getString("account"),
			rs.getString("to_account"), rs.getString("card"), rs.getString("invoice_month"), rs.getString("category"),
			rs.getString("tags"), rs.getString("installment"), rs.getString("notes"));
	}

}
