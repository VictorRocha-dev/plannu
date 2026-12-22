package com.yelvo.plannu.demo.internal.rules;

import com.yelvo.plannu.catalog.SystemCategory;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Writes the life of the fictional person of the demo, relative to a given day so the example account never looks old:
 * twelve months of transactions that end today, bills that are still to come, a card bill paid every month, installments
 * in progress, a reserve half way to its target and a small portfolio. A fixed seed makes it the same story on a given
 * day, so building it twice gives the same account. Nothing here is a real person, shop or employer; the only names that
 * exist outside the story are the banks the app already offers.
 */
public final class DemoStory {

	private static final long SEED = 20_260_101L;
	/** How far the recurring bills and the salary are written ahead of today. */
	private static final int MONTHS_AHEAD = 6;
	private static final double FALLBACK_BITCOIN = 350_000;
	/** What the Bitcoin of the story cost, against today: a modest gain. */
	private static final double BITCOIN_COST_VS_TODAY = 0.93;
	private static final double BITCOIN_QUANTITY = 0.003;
	private static final double YIELD_PER_MONTH = 0.0092;
	private static final String[] COLORS = {"5468dc", "e8632c", "2488bd", "c2417f", "b97d0c", "8457d1", "d0445c", "2e9e6b"};
	private static final AtomicLong LAST_ID = new AtomicLong();
	private static final SecureRandom IDS = new SecureRandom();

	private enum Pay {
		ACCOUNT, CARD_MAIN, CARD_TRAVEL, WALLET, MIX
	}

	private record Template(String category, List<String> names, double low, double high, int min, int max, Pay pay, String tag) {
	}

	private final LocalDate today;
	private final double bitcoinPrice;
	private final Story story = new Story();
	private final Random random = new Random(SEED);
	private final Map<String, Story.Category> categories = new HashMap<>();
	private final Map<String, Story.Tag> tags = new HashMap<>();
	private final Map<String, Story.Part> parts = new HashMap<>();
	private final Map<String, String> partOfCategory = new HashMap<>();
	private LocalDate first;
	/** Drawn for every event, used or not, to choose between the account and the card. */
	private int roll;
	private Story.Account checking;
	private Story.Account savings;
	private Story.Account wallet;
	private Story.Account reserve;
	private Story.Account invest;
	private Story.Card main;
	private Story.Card travel;

	private DemoStory(LocalDate today, double bitcoinPrice) {
		this.today = today;
		this.bitcoinPrice = bitcoinPrice;
	}

	/** The story of the day, with Bitcoin bought at a price that leaves a small gain at today's {@code bitcoinPrice} (reais). */
	public static Story of(LocalDate today, Double bitcoinPrice) {
		return new DemoStory(today, bitcoinPrice == null || bitcoinPrice <= 0 ? FALLBACK_BITCOIN : bitcoinPrice).build();
	}

	public static Story of(LocalDate today) {
		return of(today, null);
	}

	/** A time ordered id (UUID version 7), so rows of the same day keep the order they were written in. */
	static UUID nextId() {
		long counter;
		long previous;
		long wanted = System.currentTimeMillis() << 12;
		do {
			previous = LAST_ID.get();
			counter = Math.max(previous + 1, wanted);
		}
		while (!LAST_ID.compareAndSet(previous, counter));
		long msb = ((counter >>> 12) << 16) | (0x7L << 12) | (counter & 0xFFF);
		long lsb = (IDS.nextLong() & 0x3FFFFFFFFFFFFFFFL) | 0x8000000000000000L;
		return new UUID(msb, lsb);
	}

	private Story build() {
		first = today.minusMonths(11).withDayOfMonth(1);
		registries();
		budget();
		fixedSeries();
		variableLife();
		installments();
		reserve();
		investments();
		appointments();
		invoicePayments();
		story.transactions.sort(Comparator.comparing((Story.Tx t) -> t.date));
		story.transactions.forEach(t -> t.id = nextId());
		return story;
	}

	// ---- registries

	private Story.Category category(String key, String name, String kind, String color, String icon, String parentKey) {
		Story.Category category = new Story.Category(nextId(), name, kind, color, icon, parentKey == null ? null : categories.get(parentKey).id(), null);
		categories.put(key, category);
		story.categories.add(category);
		return category;
	}

	private void system() {
		for (SystemCategory system : SystemCategory.values()) {
			Story.Category category = new Story.Category(nextId(), system.displayName(), system.kind(), system.color(), system.icon(), null, system.key());
			categories.put(system.key(), category);
			story.categories.add(category);
		}
	}

	private void registries() {
		system();
		category("housing", "Moradia", "EXPENSE", COLORS[0], "home", null);
		category("rent", "Aluguel", "EXPENSE", COLORS[0], "home", "housing");
		category("condo", "Condomínio", "EXPENSE", COLORS[0], "home", "housing");
		category("energy", "Energia", "EXPENSE", COLORS[4], "energy", "housing");
		category("internet", "Internet e celular", "EXPENSE", COLORS[2], "internet", "housing");
		category("homeitems", "Casa e utensílios", "EXPENSE", COLORS[0], "store", "housing");
		category("food", "Alimentação", "EXPENSE", COLORS[1], "food", null);
		category("market", "Mercado", "EXPENSE", COLORS[1], "cart", "food");
		category("restaurants", "Restaurantes", "EXPENSE", COLORS[1], "pizza", "food");
		category("delivery", "Delivery", "EXPENSE", COLORS[1], "coffee", "food");
		category("transport", "Transporte", "EXPENSE", COLORS[2], "car", null);
		category("fuel", "Combustível", "EXPENSE", COLORS[2], "fuel", "transport");
		category("rides", "Aplicativos de transporte", "EXPENSE", COLORS[2], "transport", "transport");
		category("carcare", "Manutenção do carro", "EXPENSE", COLORS[2], "tools", "transport");
		category("carinsurance", "Seguro do carro", "EXPENSE", COLORS[2], "lock", "transport");
		category("health", "Saúde", "EXPENSE", COLORS[3], "health", null);
		category("pharmacy", "Farmácia", "EXPENSE", COLORS[3], "health", "health");
		category("doctor", "Consultas e exames", "EXPENSE", COLORS[3], "health", "health");
		category("gym", "Academia", "EXPENSE", COLORS[3], "gym", "health");
		category("selfcare", "Cuidados pessoais", "EXPENSE", COLORS[3], "personal_care", "health");
		category("leisure", "Lazer", "EXPENSE", COLORS[4], "events", null);
		category("outings", "Passeios e shows", "EXPENSE", COLORS[4], "cinema", "leisure");
		category("trips", "Viagens", "EXPENSE", COLORS[4], "travel", "leisure");
		category("streaming", "Assinaturas", "EXPENSE", COLORS[4], "subscriptions", "leisure");
		category("gifts", "Presentes", "EXPENSE", COLORS[4], "gifts", "leisure");
		category("shopping", "Compras", "EXPENSE", COLORS[5], "shopping", null);
		category("clothing", "Roupas", "EXPENSE", COLORS[5], "clothing", "shopping");
		category("gadgets", "Eletrônicos", "EXPENSE", COLORS[5], "phone", "shopping");
		category("pets", "Pets", "EXPENSE", COLORS[6], "pets", null);
		category("education", "Educação", "EXPENSE", COLORS[7], "education", null);
		category("salary", "Salário", "INCOME", COLORS[7], "salary", null);
		category("freelance", "Renda extra", "INCOME", COLORS[7], "money", null);
		for (String name : List.of("viagem", "trabalho", "casa", "presente", "saúde")) {
			Story.Tag tag = new Story.Tag(nextId(), name);
			tags.put(name, tag);
			story.tags.add(tag);
		}

		checking = account("Conta corrente", "itau", "CHECKING", COLORS[0], true);
		savings = account("Poupança", "caixa", "SAVINGS", COLORS[7], true);
		wallet = account("Carteira", null, "CASH", COLORS[4], true);
		reserve = account("Reserva de emergência", "nubank", "OTHER", COLORS[5], false);
		invest = account("Investimentos", "btgpactual", "INVESTMENT", COLORS[2], false);
		story.investmentAccounts.add(invest.id());
		main = card("Cartão principal", "nubank", COLORS[5], 1_200_000, 3, 10);
		travel = card("Cartão viagens", "itau", COLORS[1], 800_000, 20, 27);

		opening(checking, 100_000);
		opening(savings, 180_000);
		opening(wallet, 120_000);
	}

	private Story.Account account(String name, String institution, String kind, String color, boolean inTotal) {
		Story.Account account = new Story.Account(nextId(), name, institution, kind, color, inTotal, story.accounts.size());
		story.accounts.add(account);
		return account;
	}

	private Story.Card card(String name, String institution, String color, long limit, int closing, int due) {
		Story.Card card = new Story.Card(nextId(), name, institution, color, limit, closing, due, checking.id(), story.cards.size());
		story.cards.add(card);
		return card;
	}

	private Story.Tx tx(String type, String description, long cents, LocalDate date) {
		Story.Tx t = new Story.Tx(type, description, cents, date);
		story.transactions.add(t);
		return t;
	}

	private void opening(Story.Account account, long cents) {
		Story.Tx t = tx("ADJUSTMENT", "Saldo inicial", cents, first);
		t.accountId = account.id();
		t.categoryId = categories.get(SystemCategory.ADJUSTMENT_IN.key()).id();
	}

	// ---- the budget

	private void budget() {
		story.budget = new Story.Budget(900_000, YearMonth.from(today).minusMonths(6).toString());
		part("housing", "Moradia", "home", COLORS[0], "SPENDING", 330_000);
		part("food", "Mercado e comida", "cart", COLORS[1], "SPENDING", 160_000);
		part("transport", "Transporte", "car", COLORS[2], "SPENDING", 70_000);
		part("health", "Saúde e bem-estar", "health", COLORS[3], "SPENDING", 50_000);
		part("leisure", "Lazer", "events", COLORS[4], "SPENDING", 80_000);
		part("saving", "Reserva", "piggy", COLORS[5], "SAVING", 70_000);
		for (String key : List.of("rent", "condo", "energy", "internet")) {
			partOfCategory.put(key, "housing");
		}
		for (String key : List.of("market", "restaurants", "delivery")) {
			partOfCategory.put(key, "food");
		}
		for (String key : List.of("fuel", "rides", "carcare", "carinsurance")) {
			partOfCategory.put(key, "transport");
		}
		for (String key : List.of("pharmacy", "doctor", "gym", "selfcare")) {
			partOfCategory.put(key, "health");
		}
		for (String key : List.of("outings", "trips", "streaming", "gifts", "clothing")) {
			partOfCategory.put(key, "leisure");
		}
	}

	private void part(String key, String name, String icon, String color, String kind, long cents) {
		Story.Part part = new Story.Part(nextId(), name, icon, color, kind, cents, story.parts.size());
		parts.put(key, part);
		story.parts.add(part);
	}

	/** Puts an expense in the part of its category; what has none goes to "Livre". */
	private void place(Story.Tx t, String categoryKey) {
		String part = partOfCategory.get(categoryKey);
		t.budgetRule = part == null ? "FREE" : "PART";
		t.budgetPartId = part == null ? null : parts.get(part).id();
	}

	// ---- how a transaction is paid

	private LocalDate day(YearMonth month, int day) {
		return month.atDay(Math.min(day, month.lengthOfMonth()));
	}

	/** The invoice a card purchase falls into (the rule of the card cycle; an invoice is named by the month it is due). */
	static YearMonth invoiceOf(LocalDate purchase, int closingDay, int dueDay) {
		YearMonth month = YearMonth.from(purchase);
		YearMonth closesIn = purchase.getDayOfMonth() >= closingDay ? month.plusMonths(1) : month;
		return dueDay > closingDay ? closesIn : closesIn.plusMonths(1);
	}

	private static LocalDate dueDate(YearMonth invoice, int dueDay) {
		return invoice.atDay(Math.min(dueDay, invoice.lengthOfMonth()));
	}

	private void onAccount(Story.Tx t, Story.Account account) {
		t.accountId = account.id();
		t.paid = !t.date.isAfter(today);
	}

	private void onCard(Story.Tx t, Story.Card card) {
		t.cardId = card.id();
		t.paid = true;
		t.invoiceMonth = invoiceOf(t.date, card.closingDay(), card.dueDay()).toString();
	}

	private void pay(Story.Tx t, Pay how) {
		switch (how) {
			case CARD_MAIN -> onCard(t, main);
			case CARD_TRAVEL -> onCard(t, travel);
			case WALLET -> onAccount(t, wallet);
			case MIX -> {
				if (roll < 55) {
					onAccount(t, checking);
				}
				else {
					onCard(t, main);
				}
			}
			default -> onAccount(t, checking);
		}
	}

	private Story.Tx expense(String description, long cents, LocalDate date, String categoryKey, Pay how) {
		Story.Tx t = tx("EXPENSE", description, -cents, date);
		t.categoryId = categories.get(categoryKey).id();
		pay(t, how);
		place(t, categoryKey);
		return t;
	}

	private void tag(Story.Tx t, String tag) {
		if (tag != null) {
			t.tags.add(tags.get(tag).id());
		}
	}

	// ---- bills that repeat every month

	private int monthsAhead() {
		return (int) ChronoUnit.MONTHS.between(YearMonth.from(first), YearMonth.from(today)) + 1 + MONTHS_AHEAD;
	}

	private void series(String description, long cents, int dayOfMonth, String categoryKey, Pay how, boolean income, String tag) {
		UUID series = nextId();
		LocalDate start = day(YearMonth.from(first), dayOfMonth);
		int count = monthsAhead();
		for (int i = 0; i < count; i++) {
			LocalDate date = start.plusMonths(i);
			Story.Tx t;
			if (income) {
				t = tx("INCOME", description, cents, date);
				t.categoryId = categories.get(categoryKey).id();
				onAccount(t, checking);
			}
			else {
				t = expense(description, cents, date, categoryKey, how);
			}
			t.seriesId = series;
			t.seriesKind = "FIXED";
			t.periodicity = "MONTHLY";
			t.installmentNumber = i + 1;
			tag(t, tag);
		}
	}

	private void fixedSeries() {
		series("Salário", 900_000, 5, "salary", Pay.ACCOUNT, true, null);
		series("Aluguel", 220_000, 10, "rent", Pay.ACCOUNT, false, null);
		series("Condomínio", 48_000, 10, "condo", Pay.ACCOUNT, false, null);
		series("Internet", 11_990, 15, "internet", Pay.ACCOUNT, false, null);
		series("Plano do celular", 6_990, 18, "internet", Pay.CARD_MAIN, false, null);
		series("Academia", 12_990, 7, "gym", Pay.CARD_MAIN, false, "saúde");
		series("Assinatura de vídeo", 3_990, 12, "streaming", Pay.CARD_MAIN, false, null);
		series("Seguro do carro", 18_740, 22, "carinsurance", Pay.CARD_TRAVEL, false, null);
		series("Curso de inglês", 28_900, 8, "education", Pay.ACCOUNT, false, null);
	}

	// ---- the rest of the month

	private long money(double low, double high) {
		return Math.round((low + random.nextDouble() * (high - low)) * 100);
	}

	private void variableLife() {
		List<Template> templates = List.of(
			new Template("market", List.of("Supermercado", "Hortifruti", "Padaria", "Mercadinho do bairro"), 70, 270, 5, 7, Pay.MIX, null),
			new Template("restaurants", List.of("Almoço", "Jantar com amigos", "Restaurante japonês", "Pizzaria", "Café da tarde"), 30, 130, 3, 5, Pay.CARD_MAIN, null),
			new Template("delivery", List.of("Pedido de comida", "Lanche"), 24, 60, 2, 4, Pay.CARD_MAIN, null),
			new Template("rides", List.of("Corrida de aplicativo"), 12, 38, 4, 6, Pay.CARD_MAIN, null),
			new Template("fuel", List.of("Posto de combustível"), 120, 180, 2, 2, Pay.CARD_TRAVEL, null),
			new Template("pharmacy", List.of("Farmácia"), 22, 100, 1, 2, Pay.ACCOUNT, "saúde"),
			new Template("doctor", List.of("Consulta médica", "Exames de rotina"), 140, 300, 0, 1, Pay.ACCOUNT, "saúde"),
			new Template("outings", List.of("Cinema", "Show", "Bar com amigos", "Passeio no parque"), 40, 180, 1, 3, Pay.CARD_MAIN, null),
			new Template("clothing", List.of("Loja de roupas", "Calçados"), 90, 300, 0, 1, Pay.CARD_MAIN, null),
			new Template("pets", List.of("Ração", "Banho e tosa", "Veterinário"), 50, 200, 1, 1, Pay.MIX, null),
			new Template("gifts", List.of("Presente de aniversário", "Flores"), 60, 200, 0, 1, Pay.CARD_MAIN, "presente"),
			new Template("selfcare", List.of("Salão de beleza", "Manicure"), 70, 160, 0, 1, Pay.CARD_MAIN, null),
			new Template("homeitems", List.of("Produtos de limpeza", "Utensílios de cozinha"), 35, 140, 0, 1, Pay.CARD_MAIN, "casa"),
			new Template("carcare", List.of("Troca de óleo", "Revisão", "Lavagem completa"), 100, 300, 0, 1, Pay.CARD_TRAVEL, null),
			new Template("market", List.of("Feira"), 38, 80, 1, 1, Pay.WALLET, null));
		for (YearMonth month = YearMonth.from(first); !month.isAfter(YearMonth.from(today)); month = month.plusMonths(1)) {
			for (Template template : templates) {
				int count = template.min() + random.nextInt(template.max() - template.min() + 1);
				for (int i = 0; i < count; i++) {
					// Always drawn, so the story of a given day does not depend on which days of the month are still to come.
					LocalDate date = day(month, 1 + random.nextInt(28));
					String name = template.names().get(random.nextInt(template.names().size()));
					long cents = money(template.low(), template.high());
					roll = random.nextInt(100);
					if (!date.isAfter(today)) {
						tag(expense(name, cents, date, template.category(), template.pay()), template.tag());
					}
				}
			}
			energyBill(month);
			if (random.nextInt(12) < 7) {
				LocalDate date = day(month, 18 + random.nextInt(8));
				long cents = money(500, 1_100);
				if (!date.isAfter(today)) {
					Story.Tx t = tx("INCOME", "Projeto freelance", cents, date);
					t.categoryId = categories.get("freelance").id();
					onAccount(t, checking);
					tag(t, "trabalho");
				}
			}
		}
	}

	private void energyBill(YearMonth month) {
		LocalDate date = day(month, 12);
		long cents = money(140, 220);
		if (!date.isAfter(today.plusDays(10))) {
			expense("Conta de luz", cents, date, "energy", Pay.ACCOUNT);
		}
	}

	private void installments() {
		installment("Geladeira", 18_000, 12, 9, 6, main, "homeitems", "casa");
		installment("Notebook", 29_000, 10, 5, 14, main, "gadgets", null);
		installment("Sofá", 25_000, 6, 3, 9, main, "homeitems", "casa");
		installment("Passagens aéreas", 26_000, 4, 1, 14, travel, "trips", "viagem");
		Story.Tx hotel = expense("Hospedagem", 60_000, YearMonth.from(today).minusMonths(1).atDay(16), "trips", Pay.CARD_TRAVEL);
		tag(hotel, "viagem");
	}

	private void installment(String description, long each, int count, int monthsAgo, int dayOfMonth, Story.Card card, String categoryKey, String tag) {
		UUID series = nextId();
		LocalDate start = day(YearMonth.from(today).minusMonths(monthsAgo), dayOfMonth);
		YearMonth firstInvoice = invoiceOf(start, card.closingDay(), card.dueDay());
		for (int i = 0; i < count; i++) {
			Story.Tx t = tx("EXPENSE", description, -each, start.plusMonths(i));
			t.categoryId = categories.get(categoryKey).id();
			t.cardId = card.id();
			t.invoiceMonth = firstInvoice.plusMonths(i).toString();
			t.purchaseDate = start;
			t.seriesId = series;
			t.seriesKind = "INSTALLMENT";
			t.periodicity = "MONTHLY";
			t.installmentNumber = i + 1;
			t.installmentTotal = count;
			place(t, categoryKey);
			tag(t, tag);
		}
	}

	// ---- the reserve

	private Story.Tx transfer(String description, long cents, LocalDate date, Story.Account from, Story.Account to) {
		Story.Tx t = tx("TRANSFER", description, cents, date);
		t.accountId = from.id();
		t.toAccountId = to.id();
		return t;
	}

	private void reserve() {
		long balance = 620_000;
		opening(reserve, balance);
		for (YearMonth month = YearMonth.from(first); !month.isAfter(YearMonth.from(today)); month = month.plusMonths(1)) {
			if (month.isAfter(YearMonth.from(first))) {
				long yield = Math.round(balance * YIELD_PER_MONTH);
				Story.Tx t = tx("ADJUSTMENT", "Rendimento da reserva", yield, month.atDay(1));
				t.accountId = reserve.id();
				t.categoryId = categories.get(SystemCategory.ADJUSTMENT_IN.key()).id();
				t.reserveKind = "YIELD";
				balance += yield;
			}
			LocalDate deposit = day(month, 6);
			if (!deposit.isAfter(today)) {
				transfer("Guardado na reserva", 70_000, deposit, checking, reserve).reserveKind = "DEPOSIT";
				balance += 70_000;
			}
		}
		// Half way: the target is twice what is saved, to the nearest R$ 500.
		long target = Math.max(100_000, Math.round(balance * 2 / 50_000.0) * 50_000);
		story.reserve = new Story.Reserve(target, 0.1465, 70_000, balance, today.minusDays(1), reserve.id());
	}

	// ---- the portfolio

	private Story.Investment investment(String assetClass, String name, String symbol, String product, String index, Double rate, LocalDate maturity) {
		Story.Investment investment = new Story.Investment(nextId(), invest.id(), assetClass, name, symbol, product, index, rate, maturity);
		story.investments.add(investment);
		return investment;
	}

	private void buy(Story.Investment investment, int monthsAgo, int dayOfMonth, long cents, Double quantity, boolean alreadyHeld) {
		LocalDate date = alreadyHeld ? first : day(YearMonth.from(today).minusMonths(monthsAgo), dayOfMonth);
		UUID move = nextId();
		story.moves.add(new Story.Move(move, investment.id(), "BUY", date, quantity, cents));
		String label = investment.symbol() != null ? investment.symbol() : investment.name();
		Story.Tx t;
		if (alreadyHeld) {
			t = tx("ADJUSTMENT", "Já investido: " + label, cents, date);
			t.accountId = invest.id();
			t.categoryId = categories.get(SystemCategory.ADJUSTMENT_IN.key()).id();
		}
		else {
			t = transfer("Aplicação: " + label, cents, date, checking, invest);
		}
		t.investmentMoveId = move;
		t.investmentKind = "BUY";
	}

	private void investments() {
		Story.Investment treasury = investment("FIXED", "Tesouro Selic " + (today.getYear() + 3), null, "TREASURY", "SELIC", 1.0, LocalDate.of(today.getYear() + 3, 3, 1));
		buy(treasury, 0, 1, 200_000, null, true);
		// A monthly habit: a little into the Treasury on the 8th, after the reserve.
		for (int monthsAgo = 10; monthsAgo >= 1; monthsAgo--) {
			buy(treasury, monthsAgo, 8, 60_000, null, false);
		}
		Story.Investment cdb = investment("FIXED", "CDB 110% do CDI", null, "CDB", "CDI", 1.10, day(YearMonth.from(today).plusMonths(15), 1));
		buy(cdb, 8, 10, 150_000, null, false);
		buy(cdb, 3, 10, 70_000, null, false);
		Story.Investment lci = investment("FIXED", "LCI 94% do CDI", null, "LCI", "CDI", 0.94, day(YearMonth.from(today).plusMonths(11), 1));
		buy(lci, 6, 8, 120_000, null, false);
		Story.Investment fund = investment("FUND", "Fundo de renda fixa", null, null, null, null, null);
		buy(fund, 9, 15, 80_000, null, false);
		long worth = 80_000;
		for (int monthsAgo = 7; monthsAgo >= 1; monthsAgo--) {
			worth = Math.round(worth * (1.0 + 0.006 + random.nextInt(6) / 1000.0));
			story.moves.add(new Story.Move(nextId(), fund.id(), "VALUE", day(YearMonth.from(today).minusMonths(monthsAgo), 28), null, worth));
		}
		Story.Investment bitcoin = investment("CRYPTO", "Bitcoin", "BTC", null, null, null, null);
		buy(bitcoin, 5, 20, Math.round(BITCOIN_QUANTITY * bitcoinPrice * BITCOIN_COST_VS_TODAY * 100), BITCOIN_QUANTITY, false);
	}

	// ---- appointments

	private void appointment(String title, String location, LocalDate date, String time, String repeat, List<LocalDate> done) {
		story.appointments.add(new Story.Appointment(nextId(), title, location, date, time, repeat, done));
	}

	private void appointments() {
		appointment("Consulta no dentista", "Clínica Sorriso Centro", today.plusDays(6), "14:30", "NONE", List.of());
		appointment("Revisão do carro", "Oficina Central", today.plusDays(17), "08:30", "NONE", List.of());
		appointment("Consulta de rotina", "Clínica Vida", today.minusDays(4), "10:00", "NONE", List.of(today.minusDays(4)));
		appointment("Reunião de condomínio", "Salão do prédio", day(YearMonth.from(today).minusMonths(2), 15), "19:30", "MONTHLY", List.of());
		appointment("Renovar seguro do carro", null, today.minusYears(1).plusDays(24), "09:00", "YEARLY", List.of());
		appointment("Aniversário da Júlia", "Casa da Júlia", today.minusYears(2).plusDays(11), "20:00", "YEARLY", List.of());
		LocalDate yoga = today.minusWeeks(8);
		List<LocalDate> done = new ArrayList<>();
		for (LocalDate date = yoga; date.isBefore(today); date = date.plusWeeks(1)) {
			if (date.isAfter(today.minusWeeks(5))) {
				done.add(date);
			}
		}
		appointment("Aula de yoga", "Estúdio Respira", yoga, "07:00", "WEEKLY", done);
	}

	// ---- card bills

	/** Every bill that is already due was paid in full from the checking account, on its due day. */
	private void invoicePayments() {
		Map<String, Long> totals = new HashMap<>();
		Map<String, Story.Card> cards = new HashMap<>();
		for (Story.Card card : story.cards) {
			cards.put(card.id().toString(), card);
		}
		for (Story.Tx t : story.transactions) {
			if (t.cardId != null) {
				totals.merge(t.cardId + "|" + t.invoiceMonth, t.amountCents, Long::sum);
			}
		}
		List<String> keys = new ArrayList<>(totals.keySet());
		keys.sort(Comparator.naturalOrder());
		for (String key : keys) {
			String[] parts = key.split("\\|");
			Story.Card card = cards.get(parts[0]);
			YearMonth invoice = YearMonth.parse(parts[1]);
			LocalDate due = dueDate(invoice, card.dueDay());
			if (due.isAfter(today) || totals.get(key) >= 0) {
				continue;
			}
			Story.Tx t = tx("INVOICE_PAYMENT", "Pagamento de fatura", totals.get(key), due);
			t.accountId = checking.id();
			t.cardId = card.id();
			t.invoiceMonth = invoice.toString();
			t.categoryId = categories.get(SystemCategory.INVOICE_PAYMENT.key()).id();
		}
	}

}
