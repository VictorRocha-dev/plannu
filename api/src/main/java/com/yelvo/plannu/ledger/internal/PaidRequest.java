package com.yelvo.plannu.ledger.internal;

import com.yelvo.plannu.shared.web.ValidationMessages;
import jakarta.validation.constraints.NotNull;

record PaidRequest(@NotNull(message = ValidationMessages.INVALID_INPUT) Boolean paid) {
}
