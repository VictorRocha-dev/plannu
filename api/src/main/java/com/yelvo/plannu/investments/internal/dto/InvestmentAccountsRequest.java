package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

@Schema(description = "The accounts that hold investments. Replaces the list.")
public record InvestmentAccountsRequest(
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 5000, message = ValidationMessages.INVALID_INPUT)
	List<@NotNull(message = ValidationMessages.INVALID_INPUT) UUID> accountIds) {
}
