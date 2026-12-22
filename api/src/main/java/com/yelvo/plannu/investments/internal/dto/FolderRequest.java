package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record FolderRequest(@NotNull(message = ValidationMessages.INVALID_INPUT)
		@Size(max = 300, message = ValidationMessages.INVALID_INPUT) String name) {
}
