package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "The date card items count on. Account items always count on their own date. INVOICE: the day "
	+ "the invoice is due; PURCHASE: the day of the purchase; INSTALLMENT: the date of each installment.")
public enum ReportBasis {
	INVOICE, PURCHASE, INSTALLMENT
}
