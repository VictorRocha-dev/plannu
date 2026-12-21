package com.yelvo.plannu.catalog.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.TestcontainersConfiguration;
import com.yelvo.plannu.catalog.SystemCategories;
import com.yelvo.plannu.catalog.SystemCategory;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.ObjectMapper;

/**
 * The public API other modules use. Needs a request (a workspace), so a throwaway endpoint calls it.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, SystemCategoriesTests.Probe.class})
class SystemCategoriesTests {

	@RestController
	static class ProbeController {

		private final SystemCategories categories;

		ProbeController(SystemCategories categories) {
			this.categories = categories;
		}

		@GetMapping("/probe/system-category")
		UUID transfer() {
			return categories.idOf(SystemCategory.TRANSFER);
		}

	}

	@TestConfiguration(proxyBeanMethods = false)
	static class Probe {

		@Bean
		ProbeController probeController(SystemCategories categories) {
			return new ProbeController(categories);
		}

	}

	@Autowired
	private MockMvc mvc;
	@Autowired
	private ObjectMapper json;

	@Test
	void idOfCreatesTheSystemCategoriesOnFirstUseAndAlwaysAnswersTheSameRow() throws Exception {
		ApiTestSupport api = new ApiTestSupport(mvc, json);

		String first = api.read(api.call(HttpMethod.GET, "/probe/system-category"), "");
		String second = api.read(api.call(HttpMethod.GET, "/probe/system-category"), "");

		assertThat(first).isEqualTo(second);
		api.call(HttpMethod.GET, "/categories")
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.length()").value(4))
			.andExpect(jsonPath("$[?(@.id == '" + first + "')].systemKey").value("transfer"));
	}

	@Test
	void everyWorkspaceHasItsOwnRow() throws Exception {
		ApiTestSupport a = new ApiTestSupport(mvc, json);
		ApiTestSupport b = new ApiTestSupport(mvc, json);

		assertThat(a.read(a.call(HttpMethod.GET, "/probe/system-category"), ""))
			.isNotEqualTo(b.read(b.call(HttpMethod.GET, "/probe/system-category"), ""));
	}

}
