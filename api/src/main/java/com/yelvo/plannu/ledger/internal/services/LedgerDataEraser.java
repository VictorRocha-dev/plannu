package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.identity.TableWorkspaceEraser;
import com.yelvo.plannu.shared.files.FileStore;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.UUID;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Takes the transactions, their attachments (the files too) and the import records out of a workspace that is going away. First
 * in the order of the foreign keys: the transactions point at the accounts, cards and categories the other modules erase.
 * The files go before their rows: a crash in between leaves rows that name files already gone (the next run skips them), never
 * files that no row names any more.
 */
@Component
@Order(10)
class LedgerDataEraser extends TableWorkspaceEraser {

	private static final int PAGE = 500;

	private final FileStore files;

	LedgerDataEraser(JdbcClient jdbc, FileStore files) {
		super(jdbc, "transaction_tags", "attachments", "transactions", "statement_imports", "csv_presets");
		this.files = files;
	}

	@Override
	public void erase(UUID workspaceId) {
		UUID after = new UUID(0L, 0L);
		while (true) {
			List<Key> page = jdbc.sql("SELECT id, storage_key FROM attachments WHERE workspace_id = :workspace AND id > :after ORDER BY id LIMIT " + PAGE)
				.param("workspace", workspaceId).param("after", after)
				.query((rs, row) -> new Key(rs.getObject("id", UUID.class), rs.getString("storage_key"))).list();
			for (Key key : page) {
				try {
					files.delete(key.storageKey());
				}
				catch (IOException e) {
					throw new UncheckedIOException("Could not delete an attachment file", e);
				}
			}
			if (page.size() < PAGE) {
				break;
			}
			after = page.get(page.size() - 1).id();
		}
		super.erase(workspaceId);
	}

	private record Key(UUID id, String storageKey) {
	}

}
