package com.yelvo.plannu.mcp.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.yelvo.plannu.identity.CurrentWorkspace;
import com.yelvo.plannu.identity.WorkspaceRef;
import com.yelvo.plannu.identity.WorkspaceRole;
import com.yelvo.plannu.mcp.McpTools;
import com.yelvo.plannu.mcp.OverviewSection;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;

/** A section that fails must not take the overview down: the others still answer, and nothing internal leaks. */
class OverviewToolTests {

	private static OverviewSection section(String name, Supplier<Object> read) {
		return new OverviewSection() {
			@Override
			public String name() {
				return name;
			}

			@Override
			public Object read() {
				return read.get();
			}
		};
	}

	@SuppressWarnings("unchecked")
	@Test
	void aFailingSectionSaysSoAndTheRestStillAnswers() {
		McpTools tools = mock(McpTools.class);
		AtomicReference<Object> answer = new AtomicReference<>();
		when(tools.read(any())).thenAnswer(call -> {
			answer.set(((Supplier<?>) call.getArgument(0)).get());
			return null;
		});
		CurrentWorkspace workspace = mock(CurrentWorkspace.class);
		when(workspace.require()).thenReturn(new WorkspaceRef(UUID.randomUUID(), "Casa", WorkspaceRole.OWNER));
		OverviewTool overview = new OverviewTool(tools, workspace, List.of(
			section("fine", () -> Map.of("count", 1)),
			section("missing", () -> {
				throw ProblemException.notFound("Nada por aqui.");
			}),
			section("broken", () -> {
				throw new IllegalStateException("jdbc:postgresql://secret-host/db");
			})), Clock.fixed(Instant.parse("2026-05-10T12:00:00Z"), ZoneOffset.UTC));

		overview.overview();

		Map<String, Object> body = (Map<String, Object>) answer.get();
		assertThat(body.get("today")).isEqualTo("2026-05-10");
		assertThat(body.get("fine")).isEqualTo(Map.of("count", 1));
		assertThat(body.get("missing")).isEqualTo(Map.of("error", "Nada por aqui."));
		assertThat(body.get("broken")).isEqualTo(Map.of("error", "Indisponível no momento."));
		assertThat(body.toString()).doesNotContain("secret-host");
	}

}
