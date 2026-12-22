package com.yelvo.plannu.market.internal.repositories;

import com.yelvo.plannu.market.Rate;
import com.yelvo.plannu.market.RateSeries;
import java.sql.Date;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * SQL of the market cache. The tables hold public prices and rates, the same for everybody: they have no workspace and no
 * Row Level Security. Writes run in a transaction of their own, so a failed write cannot abort the one of the request.
 */
@Repository
public class MarketCacheRepository {

	/** What is stored under a key and when it was fetched (epoch milliseconds). */
	public record Entry(String payload, long fetchedAt) {
	}

	/** The first and last day stored of a series. */
	public record Span(LocalDate first, LocalDate last) {
	}

	/** A stored rate with its series. */
	public record Row(RateSeries series, Rate rate) {
	}

	private final JdbcClient jdbc;

	MarketCacheRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public Optional<Entry> find(String key) {
		return jdbc.sql("SELECT payload, fetched_at FROM market_cache WHERE key = :key").param("key", key)
			.query((rs, n) -> new Entry(rs.getString("payload"), rs.getLong("fetched_at"))).optional();
	}

	@Transactional(propagation = Propagation.REQUIRES_NEW)
	public void save(String key, String payload, long fetchedAt) {
		jdbc.sql("""
				INSERT INTO market_cache (key, payload, fetched_at) VALUES (:key, :payload, :at)
				ON CONFLICT (key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at
				""").param("key", key).param("payload", payload).param("at", fetchedAt).update();
	}

	/** Both dates are null when nothing is stored for the series. */
	public Span span(RateSeries series) {
		return jdbc.sql("SELECT min(date) AS first, max(date) AS last FROM market_rates WHERE series = :series")
			.param("series", series.name())
			.query((rs, n) -> new Span(day(rs.getDate("first")), day(rs.getDate("last")))).single();
	}

	private static LocalDate day(Date date) {
		return date == null ? null : date.toLocalDate();
	}

	@Transactional(propagation = Propagation.REQUIRES_NEW)
	public void saveRates(RateSeries series, List<Rate> rates) {
		for (Rate rate : rates) {
			jdbc.sql("""
					INSERT INTO market_rates (series, date, value) VALUES (:series, :date, :value)
					ON CONFLICT (series, date) DO UPDATE SET value = excluded.value
					""").param("series", series.name()).param("date", Date.valueOf(rate.date())).param("value", rate.value()).update();
		}
	}

	public List<Row> rates() {
		return jdbc.sql("SELECT series, date, value FROM market_rates ORDER BY date")
			.query((rs, n) -> new Row(RateSeries.valueOf(rs.getString("series")),
				new Rate(rs.getDate("date").toLocalDate(), rs.getDouble("value"))))
			.list();
	}

}
