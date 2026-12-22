package com.yelvo.plannu.reports.internal.repositories;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.reports.internal.ReportsTestBase;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/**
 * Exporting must not read a whole table before writing the first row: the driver brings the rows a few hundred at a time, as a
 * cursor, and the cursor is open while the rows are written out.
 */
class ExportStreamingTests extends ReportsTestBase {

	@Autowired
	private JdbcClient jdbc;

	@MockitoSpyBean
	private ExportRepository exports;

	@Test
	@SuppressWarnings("unchecked")
	void theRowsOfALargeTableAreReadThroughACursor() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Conta");
		api.create("/transactions", installments(expense(account, "Muitas", 100, "2026-01-01"), 480));
		api.create("/transactions", installments(expense(account, "Mais", 100, "2026-01-01"), 480));
		List<Integer> cursorsWhileWriting = new ArrayList<>();
		ExportRepository real = new ExportRepository(jdbc);
		doAnswer(call -> {
			Consumer<ExportRepository.CsvRow> each = call.getArgument(0);
			real.transactions(row -> {
				cursorsWhileWriting.add(jdbc.sql("select count(*) from pg_cursors where name <> ''").query(Integer.class).single());
				each.accept(row);
			});
			return null;
		}).when(exports).transactions(any());

		var result = api.call(HttpMethod.GET, "/export/transactions").andExpect(status().isOk()).andReturn();

		assertThat(result.getResponse().getContentAsString().lines().count()).isGreaterThan(900);
		// 960 rows are more than one fetch of the driver: while the first ones were written, the cursor was still open.
		assertThat(cursorsWhileWriting).isNotEmpty();
		assertThat(cursorsWhileWriting.get(0)).isGreaterThanOrEqualTo(1);
	}

}
