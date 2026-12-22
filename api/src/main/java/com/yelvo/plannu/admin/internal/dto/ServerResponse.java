package com.yelvo.plannu.admin.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;

@Schema(description = "How the server is doing right now. Request numbers are since the process started, except the 95th percentile, which looks at the last 30 minutes.")
public record ServerResponse(Instant at, String version, String javaVersion, long uptimeSeconds, Cpu cpu, Memory memory,
		Disk disk, Database database, Pool pool, Requests requests) {

	public record Cpu(int cores, @Schema(nullable = true, description = "Share of the CPU used by this process, 0 to 1") Double processLoad,
			@Schema(nullable = true, description = "Share of the CPU used by the whole host, 0 to 1") Double hostLoad) {
	}

	public record Memory(long heapUsedBytes, long heapMaxBytes, long hostTotalBytes, long hostFreeBytes) {
	}

	public record Disk(long totalBytes, long freeBytes) {
	}

	public record Database(long sizeBytes, List<TableSize> biggestTables) {
	}

	public record TableSize(String name, long bytes) {
	}

	public record Pool(int active, int idle, int total, int max, int waiting) {
	}

	public record Requests(long count, long errors, @Schema(description = "Server errors (5xx) over all requests, 0 to 1") double errorRate,
			double meanMillis, @Schema(nullable = true) Double p95Millis) {
	}

}
