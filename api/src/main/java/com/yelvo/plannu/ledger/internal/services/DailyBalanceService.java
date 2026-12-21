package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.accounts.AccountDirectory;
import com.yelvo.plannu.ledger.internal.dto.DailyBalanceResponse;
import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import com.yelvo.plannu.ledger.internal.repositories.TransactionRepository;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The balance at the end of each day of a period (the option of the transactions list): port of dailyBalances of the
 * old preferences.ts. Same rule as the overview's "Saldo Geral": active accounts included in the total, paid rows
 * only. Card purchases only count when the bill is paid; a transfer between two counted accounts is neutral.
 */
@Service
@Transactional(readOnly = true)
public class DailyBalanceService {

	static final int MAX_DAYS = 366;

	private final TransactionRepository transactions;
	private final AccountDirectory accounts;

	DailyBalanceService(TransactionRepository transactions, AccountDirectory accounts) {
		this.transactions = transactions;
		this.accounts = accounts;
	}

	public List<DailyBalanceResponse> balances(LocalDate start, LocalDate end) {
		if (end.isBefore(start) || ChronoUnit.DAYS.between(start, end) >= MAX_DAYS) {
			throw ProblemException.invalid("end", "Escolha um período de até um ano.");
		}
		Set<UUID> counted = accounts.idsCountedInTotal();
		Map<LocalDate, Long> byDay = new HashMap<>();
		long balance = 0;
		if (!counted.isEmpty()) {
			for (Object[] row : transactions.deltaByDayThrough(counted, TransactionType.TRANSFER, end)) {
				LocalDate day = (LocalDate) row[0];
				long cents = ((Number) row[1]).longValue();
				// What came before the period is the balance it starts with.
				if (day.isBefore(start)) {
					balance += cents;
				}
				else {
					byDay.put(day, cents);
				}
			}
		}
		List<DailyBalanceResponse> days = new ArrayList<>();
		for (LocalDate day = start; !day.isAfter(end); day = day.plusDays(1)) {
			balance += byDay.getOrDefault(day, 0L);
			days.add(new DailyBalanceResponse(day, balance));
		}
		return days;
	}

}
