package com.yelvo.plannu.admin.internal.services;

import com.sun.management.OperatingSystemMXBean;
import com.yelvo.plannu.admin.internal.dto.ServerResponse;
import com.yelvo.plannu.admin.internal.repositories.AdminRepository;
import com.zaxxer.hikari.HikariDataSource;
import com.zaxxer.hikari.HikariPoolMXBean;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.lang.management.MemoryUsage;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.List;
import javax.sql.DataSource;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.stereotype.Service;

/**
 * How the server is doing: CPU, memory and uptime from the JVM's own JMX beans, the disk from the file system, the pool from
 * Hikari's MXBean, requests from {@link RequestMetrics} (Micrometer) and the database from the catalog. Nothing here reads
 * anyone's data.
 */
@Service
public class ServerStatsService {

	private static final int BIGGEST_TABLES = 5;

	private final AdminRepository admin;
	private final DataSource dataSource;
	private final RequestMetrics requests;
	private final ObjectProvider<BuildProperties> build;
	private final Clock clock;

	ServerStatsService(AdminRepository admin, DataSource dataSource, RequestMetrics requests, ObjectProvider<BuildProperties> build,
			Clock clock) {
		this.admin = admin;
		this.dataSource = dataSource;
		this.requests = requests;
		this.build = build;
		this.clock = clock;
	}

	public ServerResponse stats() {
		var runtime = ManagementFactory.getRuntimeMXBean();
		OperatingSystemMXBean os = ManagementFactory.getPlatformMXBean(OperatingSystemMXBean.class);
		MemoryUsage heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
		BuildProperties info = build.getIfAvailable();
		return new ServerResponse(clock.instant(), info == null ? "dev" : info.getVersion(), System.getProperty("java.version"),
			runtime.getUptime() / 1000, new ServerResponse.Cpu(os.getAvailableProcessors(), load(os.getProcessCpuLoad()), load(os.getCpuLoad())),
			new ServerResponse.Memory(heap.getUsed(), heap.getMax(), os.getTotalMemorySize(), os.getFreeMemorySize()), disk(),
			new ServerResponse.Database(admin.databaseBytes(), tables()), pool(),
			new ServerResponse.Requests(requests.count(), requests.errors(), rate(), requests.meanMillis(), requests.p95Millis()));
	}

	/** The JVM answers a negative number while it has nothing to say yet. */
	private static Double load(double value) {
		return value < 0 ? null : value;
	}

	private double rate() {
		long count = requests.count();
		return count == 0 ? 0 : (double) requests.errors() / count;
	}

	private static ServerResponse.Disk disk() {
		try {
			var store = Files.getFileStore(Path.of("."));
			return new ServerResponse.Disk(store.getTotalSpace(), store.getUsableSpace());
		}
		catch (IOException e) {
			return new ServerResponse.Disk(0, 0);
		}
	}

	private List<ServerResponse.TableSize> tables() {
		return admin.biggestTables(BIGGEST_TABLES).stream().map(t -> new ServerResponse.TableSize(t.name(), t.bytes())).toList();
	}

	private ServerResponse.Pool pool() {
		HikariPoolMXBean pool = dataSource instanceof HikariDataSource hikari ? hikari.getHikariPoolMXBean() : null;
		int max = dataSource instanceof HikariDataSource hikari ? hikari.getMaximumPoolSize() : 0;
		return pool == null ? new ServerResponse.Pool(0, 0, 0, max, 0)
			: new ServerResponse.Pool(pool.getActiveConnections(), pool.getIdleConnections(), pool.getTotalConnections(), max,
				pool.getThreadsAwaitingConnection());
	}

}
