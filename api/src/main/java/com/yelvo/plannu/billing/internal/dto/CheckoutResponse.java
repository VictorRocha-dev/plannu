package com.yelvo.plannu.billing.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Where to send the person to pay: the Asaas invoice, where they pick Pix, boleto or card")
public record CheckoutResponse(String url) {
}
