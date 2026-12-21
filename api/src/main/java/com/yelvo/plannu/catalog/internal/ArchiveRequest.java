package com.yelvo.plannu.catalog.internal;

import com.yelvo.plannu.shared.web.ValidationMessages;
import jakarta.validation.constraints.NotNull;

record ArchiveRequest(@NotNull(message = ValidationMessages.INVALID_INPUT) Boolean archived) {
}
