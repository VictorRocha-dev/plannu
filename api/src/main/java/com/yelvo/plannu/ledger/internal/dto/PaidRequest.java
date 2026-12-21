package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import jakarta.validation.constraints.NotNull;

public record PaidRequest(@NotNull(message = ValidationMessages.INVALID_INPUT) Boolean paid) {
}
