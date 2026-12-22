package com.yelvo.plannu.investments.internal.rules;

import java.util.List;

/**
 * A file read into rows.
 *
 * @param skipped lines with no valid date or values
 */
public record ParsedFile(String name, FileLayout layout, List<RawRow> rows, List<PositionRow> positions, int skipped) {
}
