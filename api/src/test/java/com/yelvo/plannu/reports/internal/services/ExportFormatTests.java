package com.yelvo.plannu.reports.internal.services;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/**
 * The CSV dialect of the web's route: comma decimals without thousands separator, cells quoted only when needed.
 */
class ExportFormatTests {

	@Test
	void writesCentsWithACommaAndNoRoundingError() {
		assertThat(ExportService.amount(123456)).isEqualTo("1234,56");
		assertThat(ExportService.amount(-5)).isEqualTo("-0,05");
		assertThat(ExportService.amount(0)).isEqualTo("0,00");
		assertThat(ExportService.amount(-1_000_000_000_007L)).isEqualTo("-10000000000,07");
	}

	@Test
	void quotesACellOnlyWhenItHoldsASeparatorAQuoteOrALineBreak() {
		assertThat(ExportService.cell(null)).isEmpty();
		assertThat(ExportService.cell("plain, with comma")).isEqualTo("plain, with comma");
		assertThat(ExportService.cell("a;b")).isEqualTo("\"a;b\"");
		assertThat(ExportService.cell("say \"hi\"")).isEqualTo("\"say \"\"hi\"\"\"");
		assertThat(ExportService.cell("two\nlines")).isEqualTo("\"two\nlines\"");
		assertThat(ExportService.cell("two\rlines")).isEqualTo("\"two\rlines\"");
	}

}
