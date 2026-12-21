package com.yelvo.plannu.catalog.internal.dto;

import com.yelvo.plannu.catalog.internal.entities.CategoryKind;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

@Schema(description = "A category to create or to replace.")
public record CategoryRequest(
	@NotBlank(message = "Informe o nome da categoria.") @Size(max = 200, message = ValidationMessages.INVALID_INPUT) String name,
	@Schema(description = "EXPENSE or INCOME. Fixed once created: ignored on update.", allowableValues = {"EXPENSE", "INCOME"})
	@NotNull(message = ValidationMessages.INVALID_INPUT) CategoryKind kind,
	@Schema(description = "Hex color, with or without #. Stored lowercase without #.", example = "129e3f")
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 32, message = ValidationMessages.INVALID_INPUT) String color,
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 40, message = ValidationMessages.INVALID_INPUT) String icon,
	@Schema(description = "Main category when this one is a subcategory: same kind, and itself not a subcategory.", nullable = true)
	UUID parentId) {
}
