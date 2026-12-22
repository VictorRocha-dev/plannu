package com.yelvo.plannu.admin.internal.services;

import com.yelvo.plannu.admin.internal.dto.AdminUserPage;
import com.yelvo.plannu.admin.internal.dto.AdminUserResponse;
import com.yelvo.plannu.admin.internal.dto.SortOrder;
import com.yelvo.plannu.admin.internal.dto.UserSort;
import com.yelvo.plannu.admin.internal.repositories.AdminRepository;
import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.SubscriptionStatus;
import java.util.List;
import org.springframework.stereotype.Service;

/**
 * The people of the server, one page at a time.
 */
@Service
public class UserDirectoryService {

	static final int MAX_PAGE_SIZE = 100;
	/** Keeps page * size far from int overflow: a million pages of 100 is already past any real list. */
	static final int MAX_PAGE = 1_000_000;

	private final AdminRepository admin;

	UserDirectoryService(AdminRepository admin) {
		this.admin = admin;
	}

	/** Page numbers start at 0; an out of range page or size is brought into range. */
	public AdminUserPage list(String search, UserSort sort, SortOrder order, int page, int size) {
		int safeSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
		int safePage = Math.min(Math.max(page, 0), MAX_PAGE);
		String query = search == null ? "" : search.strip();
		List<AdminRepository.UserRow> rows = admin.users(query, sort.name(), order == SortOrder.DESC,
			safeSize, safePage * safeSize);
		List<AdminUserResponse> items = rows.stream()
			.map(row -> new AdminUserResponse(row.id(), row.name(), row.email(), row.createdAt(), row.lastSeenAt(),
				row.plan() == null ? null : Plan.valueOf(row.plan()),
				row.status() == null ? null : SubscriptionStatus.valueOf(row.status()), row.endsAt(), row.transactions(),
				row.attachmentBytes()))
			.toList();
		return new AdminUserPage(items, total(rows, query, sort, safePage), safePage, safeSize);
	}

	/** The total rides on every row; a page past the end has none, so the first page is asked for it. */
	private long total(List<AdminRepository.UserRow> rows, String query, UserSort sort, int page) {
		if (!rows.isEmpty()) {
			return rows.get(0).total();
		}
		return page == 0 ? 0 : admin.users(query, sort.name(), false, 1, 0).stream().mapToLong(AdminRepository.UserRow::total).findFirst().orElse(0);
	}

}
