package com.yelvo.plannu.accounts.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import jakarta.validation.constraints.NotNull;

public record ArchiveRequest(@NotNull(message = ValidationMessages.INVALID_INPUT) Boolean archived) {
}
