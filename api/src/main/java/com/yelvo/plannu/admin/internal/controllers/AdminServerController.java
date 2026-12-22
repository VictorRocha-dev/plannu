package com.yelvo.plannu.admin.internal.controllers;

import com.yelvo.plannu.admin.internal.dto.ServerResponse;
import com.yelvo.plannu.admin.internal.services.ServerStatsService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/admin/server")
@Tag(name = "Admin")
@ApiResponse(responseCode = "403", description = "The token does not carry the plannu-admin role",
	content = @Content(mediaType = "application/problem+json"))
class AdminServerController {

	private final ServerStatsService stats;

	AdminServerController(ServerStatsService stats) {
		this.stats = stats;
	}

	@GetMapping
	@Operation(summary = "How the server is doing",
		description = "CPU, memory, disk, database, connection pool, requests and uptime. Needs the realm role plannu-admin.")
	ServerResponse server() {
		return stats.stats();
	}

}
