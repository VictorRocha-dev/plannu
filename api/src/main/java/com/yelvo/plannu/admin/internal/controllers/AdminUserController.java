package com.yelvo.plannu.admin.internal.controllers;

import com.yelvo.plannu.admin.internal.dto.AdminUserPage;
import com.yelvo.plannu.admin.internal.dto.SortOrder;
import com.yelvo.plannu.admin.internal.dto.UserSort;
import com.yelvo.plannu.admin.internal.services.UserDirectoryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/admin/users")
@Tag(name = "Admin")
@ApiResponse(responseCode = "403", description = "The token does not carry the plannu-admin role",
	content = @Content(mediaType = "application/problem+json"))
class AdminUserController {

	private final UserDirectoryService users;

	AdminUserController(UserDirectoryService users) {
		this.users = users;
	}

	@GetMapping
	@Operation(summary = "The people of this server",
		description = "One page, searchable by name or e-mail and sortable. Counts, bytes and dates only. Needs the realm role plannu-admin.")
	AdminUserPage list(@RequestParam(required = false) @Parameter(description = "Part of the name or e-mail") String search,
			@RequestParam(defaultValue = "createdAt") UserSort sort,
			@RequestParam(defaultValue = "DESC") SortOrder order,
			@RequestParam(defaultValue = "0") @Parameter(description = "Starts at 0") int page,
			@RequestParam(defaultValue = "25") @Parameter(description = "1 to 100") int size) {
		return users.list(search, sort, order, page, size);
	}

}
