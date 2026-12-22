package com.yelvo.plannu.billing.internal.dto;

import com.yelvo.plannu.billing.CancelReason;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

/**
 * What the person wants to say when canceling. Everything is optional: canceling never depends on an answer.
 */
@Schema(description = "Optional feedback. It is kept until the account is deleted and read in the admin panel without saying who wrote it.")
public record CancelRequest(
		@Schema(nullable = true) CancelReason reason,
		@Schema(nullable = true) @Size(max = CancelRequest.MAX_COMMENT, message = "O comentário tem no máximo 500 caracteres.") String comment) {

	public static final int MAX_COMMENT = 500;

	public static final CancelRequest EMPTY = new CancelRequest(null, null);

	public CancelRequest {
		comment = comment == null || comment.isBlank() ? null : comment.strip();
	}

	public boolean saysSomething() {
		return reason != null || comment != null;
	}

	/** Without the comment: it is the person's own words and does not belong in a log. */
	@Override
	public String toString() {
		return "CancelRequest[" + reason + "]";
	}

}
