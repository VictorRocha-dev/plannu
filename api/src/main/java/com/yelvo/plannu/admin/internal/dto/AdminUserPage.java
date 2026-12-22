package com.yelvo.plannu.admin.internal.dto;

import java.util.List;

public record AdminUserPage(List<AdminUserResponse> items, long total, int page, int size) {
}
