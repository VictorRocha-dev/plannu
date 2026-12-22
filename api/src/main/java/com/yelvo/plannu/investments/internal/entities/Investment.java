package com.yelvo.plannu.investments.internal.entities;

import com.yelvo.plannu.investments.internal.rules.AssetClass;
import com.yelvo.plannu.investments.internal.rules.FixedProduct;
import com.yelvo.plannu.investments.internal.rules.FixedTerms;
import com.yelvo.plannu.investments.internal.rules.IndexKind;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.hibernate.annotations.TenantId;
import org.hibernate.annotations.UuidGenerator;

/**
 * Something the person invested in: a paper, a coin, a fund or a fixed income product. What it is worth lives in its moves.
 */
@Entity
@Table(name = "investments")
public class Investment {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	public UUID id;

	@TenantId
	UUID workspaceId;

	/** Null once the account is gone (an account that holds investments cannot be deleted). */
	public UUID accountId;

	@Column(name = "class")
	@Enumerated(EnumType.STRING)
	public AssetClass assetClass;

	public String name;

	/** Quoted classes only. */
	public String symbol;

	/** Renda fixa only. */
	@Enumerated(EnumType.STRING)
	public FixedProduct product;

	@Enumerated(EnumType.STRING)
	public IndexKind indexKind;

	public Double rate;

	public LocalDate maturity;

	public Instant createdAt = Instant.now();

	protected Investment() {
	}

	public Investment(UUID accountId, AssetClass assetClass, String symbol) {
		this.accountId = accountId;
		this.assetClass = assetClass;
		this.symbol = symbol;
	}

	public FixedTerms terms() {
		return indexKind == null ? null : new FixedTerms(indexKind, rate == null ? 0 : rate, maturity);
	}

	/** Name, kind and yield: what an edit may change. */
	public void describe(String name, FixedProduct product, FixedTerms terms) {
		this.name = name;
		this.product = assetClass == AssetClass.FIXED ? product : null;
		FixedTerms fixed = assetClass == AssetClass.FIXED ? terms : null;
		this.indexKind = fixed == null ? null : fixed.index();
		this.rate = fixed == null ? null : fixed.rate();
		this.maturity = fixed == null ? null : fixed.maturity();
	}

}
