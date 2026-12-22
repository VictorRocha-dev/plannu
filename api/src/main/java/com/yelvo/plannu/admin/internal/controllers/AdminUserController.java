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
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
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

	private static final Logger log = LoggerFactory.getLogger(AdminUserController.class);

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
			@RequestParam(defaultValue = "25") @Parameter(description = "1 to 100") int size,
			@Parameter(hidden = true) @AuthenticationPrincipal Jwt admin) {
		// Who looked at the list of people, never what was typed (it can be an e-mail address).
		log.info("Admin {} read the user list (search {}, sort {} {}, page {})", admin.getSubject(),
			search == null || search.isBlank() ? "no" : "yes", sort, order, page);
		return users.list(search, sort, order, page, size);
	}

}
