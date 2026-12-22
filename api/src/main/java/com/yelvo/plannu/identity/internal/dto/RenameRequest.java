package com.yelvo.plannu.identity.internal.dto;

import com.yelvo.plannu.identity.internal.rules.PersonName;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RenameRequest(
		@NotBlank(message = "Informe seu nome.") @Size(max = PersonName.MAX_LENGTH, message = "Use até 80 caracteres.") String name) {
}
