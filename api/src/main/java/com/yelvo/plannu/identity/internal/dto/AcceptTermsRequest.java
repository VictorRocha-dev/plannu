package com.yelvo.plannu.identity.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record AcceptTermsRequest(
		@Schema(description = "The version the person read: it must be the one in force (terms.currentVersion of GET /me)")
		@NotBlank(message = "Informe a versão dos termos.") @Size(max = 100, message = "Versão inválida.") String version) {
}
