package com.yelvo.plannu.demo.internal.repositories;

import com.yelvo.plannu.demo.internal.rules.Story;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Plain SQL on purpose, like provisioning in the identity module: the example account is written the way the other
 * modules write their own tables, and no module exposes a way to create what a whole life contains (a year of
 * transactions, a bill paid, a reserve). The tests read the result back through the real endpoints, so a column that
 * changes in a migration breaks them. Always called inside a transaction scoped to the demo workspace.
 */
@Repository
public class DemoRepository {

	/** What empties a workspace, children before parents. */
	private static final List<String> WIPE = List.of("transaction_tags", "attachments", "transactions", "investment_moves",
		"investments", "investment_imports", "investment_accounts", "watch_folder_items", "watch_folders", "watchlist",
		"reserve_accounts", "reserves", "budget_month_parts", "budget_months", "budget_parts", "budgets", "appointment_done",
		"appointments", "csv_presets", "statement_imports", "cards", "accounts", "tags");

	private final JdbcClient jdbc;

	DemoRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Only one server refreshes the demo at a time; the lock goes with the transaction. */
	public void lock() {
		jdbc.sql("SELECT pg_advisory_xact_lock(hashtext('plannu-demo-refresh'))").query().singleRow();
	}

	public void wipe(UUID workspace) {
		for (String table : WIPE) {
			jdbc.sql("DELETE FROM " + table + " WHERE workspace_id = :w").param("w", workspace).update();
		}
		// Subcategories first: a parent cannot go while a child points at it.
		jdbc.sql("DELETE FROM categories WHERE workspace_id = :w AND parent_id IS NOT NULL").param("w", workspace).update();
		jdbc.sql("DELETE FROM categories WHERE workspace_id = :w").param("w", workspace).update();
	}

	public void insert(UUID workspace, Story story) {
		for (Story.Category c : story.categories) {
			run("""
				INSERT INTO categories (id, workspace_id, name, kind, color, icon, parent_id, system_key)
				VALUES (:id, :w, :name, :kind, :color, :icon, CAST(:parent AS uuid), :key)""", workspace,
				Map.of("id", c.id(), "name", c.name(), "kind", c.kind(), "color", c.color(), "icon", c.icon()),
				nullable("parent", c.parentId(), "key", c.systemKey()));
		}
		for (Story.Tag t : story.tags) {
			run("INSERT INTO tags (id, workspace_id, name) VALUES (:id, :w, :name)", workspace, Map.of("id", t.id(), "name", t.name()), Map.of());
		}
		for (Story.Account a : story.accounts) {
			run("""
				INSERT INTO accounts (id, workspace_id, name, institution, kind, color, include_in_total, position)
				VALUES (:id, :w, :name, :institution, :kind, :color, :inTotal, :position)""", workspace,
				Map.of("id", a.id(), "name", a.name(), "kind", a.kind(), "color", a.color(), "inTotal", a.inTotal(), "position", a.position()),
				nullable("institution", a.institution()));
		}
		for (UUID account : story.investmentAccounts) {
			run("INSERT INTO investment_accounts (workspace_id, account_id) VALUES (:w, :account)", workspace, Map.of("account", account), Map.of());
		}
		for (Story.Card c : story.cards) {
			run("""
				INSERT INTO cards (id, workspace_id, name, institution, color, limit_cents, closing_day, due_day, payment_account_id, position)
				VALUES (:id, :w, :name, :institution, :color, :limit, :closing, :due, :payer, :position)""", workspace,
				Map.of("id", c.id(), "name", c.name(), "institution", c.institution(), "color", c.color(), "limit", c.limitCents(),
					"closing", c.closingDay(), "due", c.dueDay(), "payer", c.paymentAccountId(), "position", c.position()),
				Map.of());
		}
		insertPlanning(workspace, story);
		insertInvestments(workspace, story);
		for (Story.Tx t : story.transactions) {
			insertTransaction(workspace, t);
		}
		for (Story.Appointment a : story.appointments) {
			run("""
				INSERT INTO appointments (id, workspace_id, title, location, date, time_of_day, repeat_kind)
				VALUES (:id, :w, :title, :location, :date, :time, :repeat)""", workspace,
				Map.of("id", a.id(), "title", a.title(), "date", a.date(), "time", a.time(), "repeat", a.repeat()), nullable("location", a.location()));
			for (java.time.LocalDate done : a.done()) {
				run("INSERT INTO appointment_done (workspace_id, appointment_id, date) VALUES (:w, :id, :date)", workspace,
					Map.of("id", a.id(), "date", done), Map.of());
			}
		}
		// What the first-use guide asks: the example account has nothing left to set up.
		run("""
			INSERT INTO preferences (workspace_id, transactions_order, daily_balance, onboarding_status)
			VALUES (:w, 'DESC', false, 'DONE')
			ON CONFLICT (workspace_id) DO UPDATE SET onboarding_status = 'DONE'""", workspace, Map.of(), Map.of());
	}

	private void insertPlanning(UUID workspace, Story story) {
		run("INSERT INTO budgets (workspace_id, total_cents, since_month) VALUES (:w, :total, :since)", workspace,
			Map.of("total", story.budget.totalCents(), "since", story.budget.sinceMonth()), Map.of());
		for (Story.Part p : story.parts) {
			run("""
				INSERT INTO budget_parts (id, workspace_id, name, icon, color, kind, amount_cents, position)
				VALUES (:id, :w, :name, :icon, :color, :kind, :amount, :position)""", workspace,
				Map.of("id", p.id(), "name", p.name(), "icon", p.icon(), "color", p.color(), "kind", p.kind(), "amount", p.amountCents(),
					"position", p.position()), Map.of());
		}
		Story.Reserve r = story.reserve;
		run("""
			INSERT INTO reserves (workspace_id, target_cents, yield_kind, cdi_share, cdi_rate, plan_mode, monthly_cents, celebrated_cents, yield_since)
			VALUES (:w, :target, 'CDI', 1, :cdi, 'MONTHLY', :monthly, :celebrated, :since)""", workspace,
			Map.of("target", r.targetCents(), "cdi", r.cdiRate(), "monthly", r.monthlyCents(), "celebrated", r.celebratedCents(), "since", r.yieldSince()),
			Map.of());
		run("INSERT INTO reserve_accounts (workspace_id, account_id) VALUES (:w, :account)", workspace, Map.of("account", r.accountId()), Map.of());
	}

	private void insertInvestments(UUID workspace, Story story) {
		for (Story.Investment i : story.investments) {
			run("""
				INSERT INTO investments (id, workspace_id, account_id, class, name, symbol, product, index_kind, rate, maturity)
				VALUES (:id, :w, :account, :class, :name, :symbol, :product, :index, :rate, CAST(:maturity AS date))""", workspace,
				Map.of("id", i.id(), "account", i.accountId(), "class", i.assetClass(), "name", i.name()),
				nullable("symbol", i.symbol(), "product", i.product(), "index", i.indexKind(), "rate", i.rate(), "maturity", i.maturity()));
		}
		for (Story.Move m : story.moves) {
			run("""
				INSERT INTO investment_moves (id, workspace_id, investment_id, kind, date, quantity, amount_cents)
				VALUES (:id, :w, :investment, :kind, :date, :quantity, :amount)""", workspace,
				Map.of("id", m.id(), "investment", m.investmentId(), "kind", m.kind(), "date", m.date(), "amount", m.amountCents()),
				nullable("quantity", m.quantity()));
		}
	}

	private void insertTransaction(UUID workspace, Story.Tx t) {
		Map<String, Object> values = new HashMap<>(Map.of("id", t.id, "type", t.type, "description", t.description,
			"amount", t.amountCents, "date", t.date, "purchase", t.purchaseDate, "paid", t.paid));
		values.putAll(nullable("account", t.accountId, "toAccount", t.toAccountId, "card", t.cardId, "invoice", t.invoiceMonth,
			"category", t.categoryId, "notes", t.notes, "series", t.seriesId, "seriesKind", t.seriesKind, "periodicity", t.periodicity,
			"number", t.installmentNumber, "total", t.installmentTotal, "rule", t.budgetRule, "part", t.budgetPartId,
			"reserveKind", t.reserveKind, "reserveReason", t.reserveReason, "move", t.investmentMoveId, "investmentKind", t.investmentKind));
		run("""
			INSERT INTO transactions (id, workspace_id, type, description, amount_cents, date, purchase_date, paid, account_id, to_account_id,
				card_id, invoice_month, category_id, notes, series_id, series_kind, periodicity, installment_number, installment_total,
				budget_rule, budget_part_id, reserve_kind, reserve_reason, investment_move_id, investment_kind)
			VALUES (:id, :w, :type, :description, :amount, :date, :purchase, :paid, CAST(:account AS uuid), CAST(:toAccount AS uuid),
				CAST(:card AS uuid), :invoice, CAST(:category AS uuid), :notes, CAST(:series AS uuid), :seriesKind, :periodicity,
				CAST(:number AS integer), CAST(:total AS integer), :rule, CAST(:part AS uuid), :reserveKind, :reserveReason,
				CAST(:move AS uuid), :investmentKind)""", workspace, values, Map.of());
		for (UUID tag : t.tags) {
			run("INSERT INTO transaction_tags (workspace_id, transaction_id, tag_id) VALUES (:w, :id, :tag)", workspace,
				Map.of("id", t.id, "tag", tag), Map.of());
		}
	}

	private void run(String sql, UUID workspace, Map<String, Object> values, Map<String, Object> optional) {
		JdbcClient.StatementSpec statement = jdbc.sql(sql).param("w", workspace);
		for (Map.Entry<String, Object> value : values.entrySet()) {
			statement = statement.param(value.getKey(), value.getValue());
		}
		for (Map.Entry<String, Object> value : optional.entrySet()) {
			statement = statement.param(value.getKey(), value.getValue());
		}
		statement.update();
	}

	/** Parameters that may be null (name, value, name, value...): a null is bound as such, whatever the column type. */
	private static Map<String, Object> nullable(Object... pairs) {
		Map<String, Object> out = new HashMap<>();
		for (int i = 0; i < pairs.length; i += 2) {
			out.put((String) pairs[i], pairs[i + 1]);
		}
		return out;
	}

}
