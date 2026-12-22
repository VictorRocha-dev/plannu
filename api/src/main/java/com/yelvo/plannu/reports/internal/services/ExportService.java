package com.yelvo.plannu.reports.internal.services;

import com.yelvo.plannu.reports.internal.repositories.ExportRepository;
import com.yelvo.plannu.reports.internal.repositories.ExportRepository.AttachmentFile;
import com.yelvo.plannu.reports.internal.repositories.ExportRepository.CsvRow;
import com.yelvo.plannu.reports.internal.repositories.ExportTable;
import com.yelvo.plannu.shared.files.FileStore;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.UncheckedIOException;
import java.io.Writer;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The two exports, written with the JDK only: "Exportar lançamentos" (CSV that opens straight in Excel: BOM,
 * semicolon, comma decimals) and "Exportar meus dados" (a ZIP with every table of the workspace as JSON and the
 * attached files). Both write while they read, so a large workspace is never held in memory; the transaction stays
 * open meanwhile, because Row Level Security needs it to know whose rows these are.
 */
@Service
@Transactional(readOnly = true)
public class ExportService {

	private static final String HEADER = "Data;Data da compra;Descrição;Valor;Tipo;Pago;Conta;Conta destino;Cartão;Fatura;"
		+ "Categoria;Tags;Parcela;Observação";
	private static final Map<String, String> TYPES = Map.of("EXPENSE", "Despesa", "INCOME", "Receita",
		"TRANSFER", "Transferência", "ADJUSTMENT", "Ajuste de saldo", "INVOICE_PAYMENT", "Pagamento de fatura");
	private static final Pattern NEEDS_QUOTES = Pattern.compile("[;\"\\r\\n]");
	private static final Pattern FOLDERS = Pattern.compile("[\\\\/]");

	private final ExportRepository exports;
	private final FileStore files;
	private final Clock clock;

	ExportService(ExportRepository exports, FileStore files, Clock clock) {
		this.exports = exports;
		this.files = files;
		this.clock = clock;
	}

	/** Every transaction, oldest first. */
	public void writeTransactionsCsv(OutputStream out) {
		try {
			Writer writer = new OutputStreamWriter(out, StandardCharsets.UTF_8);
			writer.write('\uFEFF');
			writer.write(HEADER);
			exports.transactions(row -> line(writer, row));
			writer.flush();
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	/** A ZIP: dados/{table}.json for each table, anexos/{transaction}/{id}-{name} for each file, and LEIA-ME.txt. */
	public void writeDataArchive(OutputStream out) {
		Map<String, Long> counts = new LinkedHashMap<>();
		try {
			ZipOutputStream zip = new ZipOutputStream(out);
			for (ExportTable table : ExportTable.ALL) {
				zip.putNextEntry(new ZipEntry("dados/" + table.name() + ".json"));
				long[] count = {0};
				write(zip, "[");
				exports.rows(table, json -> {
					write(zip, (count[0]++ == 0 ? "\n" : ",\n") + json);
				});
				write(zip, count[0] == 0 ? "]" : "\n]");
				zip.closeEntry();
				counts.put(table.name(), count[0]);
			}
			for (AttachmentFile file : exports.attachments()) {
				// Copied as it is read: an attachment can have up to 10 MB, and there can be hundreds of them.
				try (InputStream content = files.open(file.storageKey()).orElse(null)) {
					if (content != null) {
						zip.putNextEntry(new ZipEntry("anexos/" + file.transactionId() + "/" + file.id() + "-" + fileName(file.name())));
						content.transferTo(zip);
						zip.closeEntry();
					}
				}
			}
			zip.putNextEntry(new ZipEntry("LEIA-ME.txt"));
			write(zip, readme(counts));
			zip.closeEntry();
			zip.finish();
			zip.flush();
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private String readme(Map<String, Long> counts) {
		StringBuilder text = new StringBuilder("Exportação dos seus dados do Plannu, gerada em ")
			.append(Instant.now(clock)).append(".\n\n")
			.append("dados/: cada tabela do seu espaço de trabalho em JSON (valores em centavos; despesas negativas).\n")
			.append("anexos/: os arquivos anexados, numa pasta por lançamento (transaction_id).\n\n");
		counts.forEach((table, n) -> text.append(table).append(": ").append(n).append('\n'));
		return text.toString();
	}

	private static String fileName(String name) {
		return FOLDERS.matcher(name).replaceAll("_");
	}

	private static void write(OutputStream out, String text) {
		try {
			out.write(text.getBytes(StandardCharsets.UTF_8));
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private static void line(Writer writer, CsvRow r) {
		// Dates, the amount, the type and the paid flag are written by us; everything else is text a person typed.
		String[] cells = {cell(r.date()), cell(r.purchaseDate()), text(r.description()), cell(amount(r.amountCents())),
			cell(TYPES.getOrDefault(r.type(), r.type())), cell(r.paid() ? "sim" : "não"), text(r.account()),
			text(r.toAccount()), text(r.card()), text(r.invoice()), text(r.category()), text(r.tags()),
			text(r.installment()), text(r.notes())};
		try {
			writer.write("\r\n");
			for (int i = 0; i < cells.length; i++) {
				writer.write((i == 0 ? "" : ";") + cells[i]);
			}
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	/** 123456 becomes "1234,56"; no thousands separator, as the web writes it. */
	static String amount(long cents) {
		return BigDecimal.valueOf(cents, 2).toPlainString().replace('.', ',');
	}

	/**
	 * A cell with text a person typed. Excel and Sheets run what starts with = + - @ (or a tab or CR) as a formula, so
	 * those get a leading apostrophe (OWASP "CSV Injection"); the apostrophe is the spreadsheet's own text marker.
	 */
	static String text(String value) {
		boolean formula = value != null && !value.isEmpty() && "=+-@\t\r".indexOf(value.charAt(0)) >= 0;
		return cell(formula ? "'" + value : value);
	}

	static String cell(String value) {
		String text = value == null ? "" : value;
		return NEEDS_QUOTES.matcher(text).find() ? "\"" + text.replace("\"", "\"\"") + "\"" : text;
	}

}
