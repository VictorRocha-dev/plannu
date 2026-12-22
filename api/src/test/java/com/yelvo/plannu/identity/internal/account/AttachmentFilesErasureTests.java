package com.yelvo.plannu.identity.internal.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeast;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.shared.files.FileStore;
import java.io.IOException;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/**
 * The attachment files of a workspace that goes away: every one is deleted (also past the first page of the query), and a file
 * the store cannot delete stops the deletion with a record, instead of leaving rows without files or files without rows.
 */
class AttachmentFilesErasureTests extends AccountTestBase {

	@MockitoSpyBean
	private FileStore store;

	@Test
	void everyFileGoesEvenPastTheFirstPageOfTheQuery() throws Exception {
		reset(store);
		ApiTestSupport api = person();
		String workspace = seed(api);
		execute("INSERT INTO attachments (workspace_id, transaction_id, name, mime, size, storage_key) "
			+ "SELECT workspace_id, transaction_id, 'extra-' || n, mime, size, 'extra/' || n FROM attachments, generate_series(1, 600) n "
			+ "WHERE workspace_id = '" + workspace + "' LIMIT 600");
		long attachments = count("SELECT count(*) FROM attachments WHERE workspace_id = '" + workspace + "'");
		assertThat(attachments).isGreaterThan(500);
		requestDeletion(api);

		runUntilDone();

		assertThat(count("SELECT count(*) FROM attachments WHERE workspace_id = '" + workspace + "'")).isZero();
		verify(store, atLeast((int) attachments)).delete(anyString());
	}

	@Test
	void aFileThatCannotBeDeletedStopsTheDeletionWithARecordAndLeavesTheRows() throws Exception {
		reset(store);
		ApiTestSupport api = person();
		String workspace = seed(api);
		String id = api.userId();
		requestDeletion(api);
		doThrow(new IOException("disk gone")).when(store).delete(anyString());

		runUntilDone();

		assertThat(one("SELECT purge_last_error FROM users WHERE id = '" + id + "'")).isEqualTo("UncheckedIOException");
		assertThat(count("SELECT count(*) FROM attachments WHERE workspace_id = '" + workspace + "'")).isPositive();
		assertThat(count("SELECT count(*) FROM users WHERE id = '" + id + "'")).isEqualTo(1);
	}

}
