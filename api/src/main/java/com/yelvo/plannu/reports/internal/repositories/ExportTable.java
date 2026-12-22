package com.yelvo.plannu.reports.internal.repositories;

import java.util.List;

/**
 * A table of the workspace in "Exportar meus dados". The list is explicit on purpose: a new table is not exported by
 * accident (and ExportTablesTests fails until someone decides whether it is the person's data).
 *
 * @param expression what becomes the JSON of the row ({@code t} is the row)
 * @param orderBy a stable order
 */
public record ExportTable(String name, String expression, String orderBy) {

	private static ExportTable of(String name, String orderBy) {
		return new ExportTable(name, "to_jsonb(t)", orderBy);
	}

	/** Parents before children, so the archive reads in the order the data was built. */
	public static final List<ExportTable> ALL = List.of(
		of("accounts", "t.id"),
		of("cards", "t.id"),
		of("categories", "t.id"),
		of("tags", "t.id"),
		of("transactions", "t.id"),
		of("transaction_tags", "t.transaction_id, t.tag_id"),
		// The key of the file in the store is the server's, not the person's.
		new ExportTable("attachments", "to_jsonb(t) - 'storage_key'", "t.id"),
		of("budgets", "t.id"),
		of("budget_parts", "t.id"),
		of("budget_months", "t.id"),
		of("budget_month_parts", "t.part_id, t.month"),
		of("reserves", "t.id"),
		of("reserve_accounts", "t.id"),
		of("appointments", "t.id"),
		of("appointment_done", "t.appointment_id, t.date"),
		of("preferences", "t.id"),
		of("investment_accounts", "t.id"),
		of("investments", "t.id"),
		of("investment_moves", "t.seq"),
		of("investment_imports", "t.id"),
		of("statement_imports", "t.id"),
		of("csv_presets", "t.id"),
		of("watchlist", "t.seq"),
		of("watch_folders", "t.id"),
		of("watch_folder_items", "t.folder_id, t.watch_id"),
		of("cancellation_feedback", "t.created_at, t.id"));

	/** Tables with a workspace_id that are not exported: who is in the workspace is not the person's data to take away. */
	public static final List<String> LEFT_OUT = List.of(
		"workspace_members",
		// The account's billing record (Asaas ids, status, dates): what the operator needs to charge, not the person's finances.
		// Payments themselves are in Asaas, and the CPF was never kept.
		"subscriptions",
		"subscription_asaas_ids");

}
