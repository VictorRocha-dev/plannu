package com.yelvo.plannu.mcp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.yelvo.plannu.billing.WriteGuard;
import com.yelvo.plannu.identity.CurrentWorkspace;
import com.yelvo.plannu.identity.WorkspaceRef;
import com.yelvo.plannu.identity.WorkspaceRole;
import com.yelvo.plannu.mcp.internal.ToolResults;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import jakarta.validation.Validation;
import java.time.YearMonth;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The runner every tool goes through: the order of its checks matters (session, then subscription, then the work). */
class McpToolsTests {

	private final CurrentWorkspace workspace = mock(CurrentWorkspace.class);
	private final WriteGuard guard = mock(WriteGuard.class);
	private final ToolResults results = mock(ToolResults.class);
	private final McpTools tools = new McpTools(workspace, guard, Validation.buildDefaultValidatorFactory().getValidator(), results);

	private void signedIn() {
		when(workspace.find()).thenReturn(Optional.of(new WorkspaceRef(UUID.randomUUID(), "Casa", WorkspaceRole.OWNER)));
	}

	@Test
	void withoutAWorkspaceNothingRunsNotEvenTheSubscriptionCheck() {
		when(workspace.find()).thenReturn(Optional.empty());
		CallToolResult refused = CallToolResult.builder().isError(true).build();
		when(results.failure(anyInt(), anyString())).thenReturn(refused);
		boolean[] ran = { false };

		CallToolResult answer = tools.write(() -> {
			ran[0] = true;
			return "x";
		});

		assertThat(answer).isSameAs(refused);
		assertThat(ran[0]).isFalse();
		verify(results).failure(401, "Sessão inválida. Conecte o Plannu de novo.");
		verify(guard, never()).requireFullAccess();
	}

	@Test
	void anUnexpectedErrorIsLoggedAndTheAssistantOnlySeesAGenericMessage() {
		signedIn();

		tools.read(() -> {
			throw new IllegalStateException("password=hunter2 at jdbc://internal");
		});

		verify(results).failure(500, "Não foi possível concluir. Tente de novo em instantes.");
	}

	@Test
	void readsNeverAskTheSubscriptionAndWritesAlwaysDo() {
		signedIn();
		when(results.success(any())).thenReturn(null);

		tools.read(() -> "r");
		verify(guard, never()).requireFullAccess();
		tools.write(() -> "w");
		verify(guard).requireFullAccess();
	}

	@Test
	void aMissingRequestAndABadMonthAreInputErrors() {
		assertThatThrownBy(() -> tools.valid(null)).isInstanceOf(ToolInputException.class);
		assertThat(McpTools.month(null)).isNull();
		assertThat(McpTools.month(" 2026-05 ")).isEqualTo(YearMonth.of(2026, 5));
		assertThatThrownBy(() -> McpTools.month("maio")).isInstanceOf(ToolInputException.class).hasMessageContaining("AAAA-MM");
	}

}
