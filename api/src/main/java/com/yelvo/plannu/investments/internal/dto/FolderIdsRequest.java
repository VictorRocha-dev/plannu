package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

@Schema(description = "The folders a favorite is in. Replaces the list.")
public record FolderIdsRequest(@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 500, message = ValidationMessages.INVALID_INPUT)
		List<@NotNull(message = ValidationMessages.INVALID_INPUT) UUID> folderIds) {
}
