package com.yelvo.plannu.admin.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

@Schema(description = "Free access for an e-mail address, with or without an account yet.")
public record CourtesyGrantRequest(
		@NotBlank @Size(max = 254) @Schema(description = "Matched against the verified e-mail of the person, trimmed and lower case; "
			+ "Gmail dots and plus tags are different addresses") String email,
		@Size(max = 200) @Schema(nullable = true, description = "Free text for the owner (who is this, why)") String note,
		@Schema(nullable = true, description = "Last day of the free access; empty: no end") LocalDate endsOn) {
}
