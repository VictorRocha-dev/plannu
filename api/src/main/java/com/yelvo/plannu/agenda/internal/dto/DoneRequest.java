package com.yelvo.plannu.agenda.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "Marks one occurrence as done, or as pending again.")
public record DoneRequest(@NotNull(message = ValidationMessages.INVALID_INPUT) Boolean done) {
}
