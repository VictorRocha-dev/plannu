package com.yelvo.plannu.planning.internal.dto;

import java.util.UUID;

public record ReserveWithAccountResponse(UUID accountId, ReserveResponse reserve) {
}
