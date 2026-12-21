package com.yelvo.plannu.reports.internal;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.planning.internal.PlanningTestBase;
import java.util.HashMap;
import java.util.Map;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

/**
 * Arrangement of the reports tests: the data of web/test/reports.test.ts and report-insights.test.ts, entered through
 * the API (a checking and a savings account, a card closing on the 4th and due on the 10th, and some categories).
 */
public abstract class ReportsTestBase extends PlanningTestBase {

	public static String category(ApiTestSupport api, String name, String kind, String parentId) throws Exception {
		Map<String, Object> body = new HashMap<>();
		body.put("name", name);
		body.put("kind", kind);
		body.put("color", "c" + name.length());
		body.put("icon", "i" + name.length());
		body.put("parentId", parentId);
		return api.create("/categories", body);
	}

	public static String category(ApiTestSupport api, String name, String kind) throws Exception {
		return category(api, name, kind, null);
	}

	protected static Map<String, Object> in(Map<String, Object> body, String categoryId) {
		body.put("categoryId", categoryId);
		return body;
	}

	protected static Map<String, Object> unpaid(Map<String, Object> body) {
		body.put("paid", false);
		return body;
	}

	protected static Map<String, Object> installments(Map<String, Object> body, int count) {
		body.put("repeat", Map.of("mode", "INSTALLMENT", "count", count, "periodicity", "MONTHLY"));
		return body;
	}

	protected static Map<String, Object> fixed(Map<String, Object> body) {
		body.put("repeat", Map.of("mode", "FIXED", "periodicity", "MONTHLY"));
		return body;
	}

	protected ResultActions get(ApiTestSupport api, String path) throws Exception {
		return api.call(HttpMethod.GET, path);
	}

	protected JsonNode json(ApiTestSupport api, String path) throws Exception {
		ResultActions result = get(api, path).andExpect(status().isOk());
		return json.readTree(result.andReturn().getResponse().getContentAsString());
	}

	/** A summary of a section's groups: name=total, in order. */
	protected static String groups(JsonNode section) {
		StringBuilder text = new StringBuilder();
		for (JsonNode group : section.get("groups")) {
			text.append(text.isEmpty() ? "" : ", ").append(group.get("name").asText()).append('=').append(group.get("totalCents").asLong());
		}
		return text.toString();
	}

}
