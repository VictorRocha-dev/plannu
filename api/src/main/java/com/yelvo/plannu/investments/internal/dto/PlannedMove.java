package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.investments.internal.rules.ImportSource;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;

/**
 * A move the files propose.
 */
@Schema(description = "A move the files propose for an asset.")
public class PlannedMove {

	@Schema(description = "Identifies the row of the file; what the commit takes in selected.")
	public String key;
	public PlannedKind kind;
	@Schema(description = "\"Compra\", \"Dividendo\", \"JCP\", \"Desdobramento\"...")
	public String label;
	public LocalDate date;
	@Schema(description = "As in the file. Adjusts: signed, + in, - out. Null when the file has none (renda fixa).", nullable = true)
	public Double quantity;
	@Schema(description = "In reais.", nullable = true)
	public Double price;
	@Schema(description = "0 on adjusts.")
	public long amountCents;
	public ImportSource source;
	@Schema(description = "Index of the file in the request.")
	public int file;
	public int line;
	@Schema(description = "A vencimento takes everything that is left.")
	public boolean ends;
	@Schema(description = "Why it is probably already in Plannu; null when it is new.", nullable = true)
	public String duplicate;

	public PlannedMove(String key, PlannedKind kind, String label, LocalDate date, Double quantity, Double price,
			long amountCents, ImportSource source, int file, int line, boolean ends) {
		this.key = key;
		this.kind = kind;
		this.label = label;
		this.date = date;
		this.quantity = quantity;
		this.price = price;
		this.amountCents = amountCents;
		this.source = source;
		this.file = file;
		this.line = line;
		this.ends = ends;
	}

}
