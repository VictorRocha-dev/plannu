package com.yelvo.plannu.catalog.internal;

import com.yelvo.plannu.shared.web.ValidationMessages;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

record TagRequest(
	@NotBlank(message = "Informe o nome da tag.") @Size(max = 60, message = ValidationMessages.INVALID_INPUT) String name) {
}
