package com.yelvo.plannu.investments.internal.entities;

import com.yelvo.plannu.market.QuotedClass;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * A paper or coin the person follows, with or without investing in it.
 */
@Entity
@Table(name = "watchlist")
public class WatchlistItem {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	@Column(insertable = false, updatable = false)
	public Long seq;

	@Column(name = "class")
	@Enumerated(EnumType.STRING)
	public QuotedClass assetClass;

	public String symbol;

	public String name;

	public Instant createdAt = Instant.now();

	protected WatchlistItem() {
	}

	public WatchlistItem(QuotedClass assetClass, String symbol, String name) {
		this.assetClass = assetClass;
		this.symbol = symbol;
		this.name = name;
	}

}
