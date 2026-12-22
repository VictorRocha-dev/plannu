package com.yelvo.plannu.catalog.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import jakarta.validation.constraints.NotNull;

@io.swagger.v3.oas.annotations.media.Schema(name = "CatalogArchiveRequest")
public record ArchiveRequest(@NotNull(message = ValidationMessages.INVALID_INPUT) Boolean archived) {
}
