package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.investments.internal.rules.FileLayout;

public record PlannedFile(String name, FileLayout layout, int rows, int skipped) {
}
