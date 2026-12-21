package com.yelvo.plannu.catalog.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.TestcontainersConfiguration;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class CategoryEndpointTests {

	@Autowired
	private MockMvc mvc;
	@Autowired
	private ObjectMapper json;

	private ApiTestSupport user() {
		return new ApiTestSupport(mvc, json);
	}

	private static Map<String, Object> category(String name, String kind, String parentId) {
		Map<String, Object> body = new java.util.HashMap<>(Map.of("name", name, "kind", kind, "color", "#AABBCC", "icon", "food"));
		if (parentId != null) {
			body.put("parentId", parentId);
		}
		return body;
	}

	@Test
	void everyWorkspaceHasTheFourSystemCategoriesOnce() throws Exception {
		ApiTestSupport api = user();

		for (int i = 0; i < 2; i++) {
			api.call(HttpMethod.GET, "/categories")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(4))
				.andExpect(jsonPath("$[?(@.systemKey == 'transfer')].name").value("Transferências"))
				.andExpect(jsonPath("$[?(@.systemKey == 'invoice_payment')].kind").value("SYSTEM"))
				.andExpect(jsonPath("$[?(@.systemKey == 'adjustment_out')].kind").value("EXPENSE"))
				.andExpect(jsonPath("$[?(@.systemKey == 'adjustment_in')].kind").value("INCOME"));
		}
	}

	@Test
	void systemCategoriesCannotBeChanged() throws Exception {
		ApiTestSupport api = user();
		String id = api.read(api.call(HttpMethod.GET, "/categories"), "/0/id");

		api.call(HttpMethod.PUT, "/categories/" + id, category("x", "EXPENSE", null))
			.andExpect(status().isConflict())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
		api.call(HttpMethod.PATCH, "/categories/" + id, Map.of("archived", true)).andExpect(status().isConflict());
		api.call(HttpMethod.DELETE, "/categories/" + id)
			.andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("Esta categoria é do sistema e não pode ser alterada."));
	}

	@Test
	void createNormalizesTheColorAndListsByKindAndName() throws Exception {
		ApiTestSupport api = user();
		var created = api.call(HttpMethod.POST, "/categories", category("  Mercado ", "EXPENSE", null))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.name").value("Mercado"))
			.andExpect(jsonPath("$.color").value("aabbcc"))
			.andExpect(jsonPath("$.systemKey").doesNotExist())
			.andReturn();
		String id = json.readTree(created.getResponse().getContentAsString()).at("/id").asText();
		assertThat(created.getResponse().getHeader("Location")).isEqualTo("/categories/" + id);
		api.create("/categories", category("salário", "INCOME", null));
		api.create("/categories", category("Bebidas", "EXPENSE", null));

		// expense before income before system; names ignoring case
		api.call(HttpMethod.GET, "/categories")
			.andExpect(jsonPath("$.length()").value(7))
			.andExpect(jsonPath("$[0].name").value("Ajustes de saldo"))
			.andExpect(jsonPath("$[1].name").value("Bebidas"))
			.andExpect(jsonPath("$[2].name").value("Mercado"))
			.andExpect(jsonPath("$[3].name").value("Ajustes de saldo (entrada)"))
			.andExpect(jsonPath("$[4].name").value("salário"))
			.andExpect(jsonPath("$[5].kind").value("SYSTEM"));
	}

	@Test
	void subcategoryRulesMatchTheOldOnes() throws Exception {
		ApiTestSupport api = user();
		String main = api.create("/categories", category("Casa", "EXPENSE", null));
		String income = api.create("/categories", category("Renda", "INCOME", null));
		String sub = api.create("/categories", category("Luz", "EXPENSE", main));

		api.call(HttpMethod.POST, "/categories", category("Bad", "EXPENSE", income))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("parentId"))
			.andExpect(jsonPath("$.detail").value("A categoria principal precisa ser do mesmo tipo."));
		api.call(HttpMethod.POST, "/categories", category("Bad", "EXPENSE", UUID.randomUUID().toString()))
			.andExpect(jsonPath("$.detail").value("A categoria principal precisa ser do mesmo tipo."));
		api.call(HttpMethod.POST, "/categories", category("Bad", "EXPENSE", sub))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Subcategorias não podem ter subcategorias."));
		api.call(HttpMethod.PUT, "/categories/" + main, category("Casa", "EXPENSE", main))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Uma categoria não pode ser subcategoria dela mesma."));
		// a main category that has subcategories cannot become one (hole in the old code, closed here)
		String other = api.create("/categories", category("Outra", "EXPENSE", null));
		api.call(HttpMethod.PUT, "/categories/" + main, category("Casa", "EXPENSE", other))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Subcategorias não podem ter subcategorias."));
	}

	@Test
	void updateKeepsTheKindAndMovesBetweenParents() throws Exception {
		ApiTestSupport api = user();
		String main = api.create("/categories", category("Casa", "EXPENSE", null));
		String id = api.create("/categories", category("Luz", "EXPENSE", null));

		api.call(HttpMethod.PUT, "/categories/" + id, category("Energia", "INCOME", main))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.name").value("Energia"))
			.andExpect(jsonPath("$.kind").value("EXPENSE"))
			.andExpect(jsonPath("$.parentId").value(main));
		api.call(HttpMethod.PUT, "/categories/" + id, category("Energia", "EXPENSE", null))
			.andExpect(jsonPath("$.parentId").doesNotExist());
	}

	@Test
	void archiveAndRestore() throws Exception {
		ApiTestSupport api = user();
		String id = api.create("/categories", category("Casa", "EXPENSE", null));

		api.call(HttpMethod.PATCH, "/categories/" + id, Map.of("archived", true)).andExpect(jsonPath("$.archived").value(true));
		api.call(HttpMethod.GET, "/categories").andExpect(jsonPath("$.length()").value(4));
		api.call(HttpMethod.GET, "/categories?includeArchived=true").andExpect(jsonPath("$.length()").value(5));
		api.call(HttpMethod.PATCH, "/categories/" + id, Map.of("archived", false)).andExpect(jsonPath("$.archived").value(false));
	}

	@Test
	void deleteTurnsSubcategoriesIntoMainOnesAndValidatesMoveTo() throws Exception {
		ApiTestSupport api = user();
		String main = api.create("/categories", category("Casa", "EXPENSE", null));
		String sub = api.create("/categories", category("Luz", "EXPENSE", main));
		String target = api.create("/categories", category("Outros", "EXPENSE", null));

		api.call(HttpMethod.DELETE, "/categories/" + main + "?moveTo=" + main)
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("moveTo"));
		api.call(HttpMethod.DELETE, "/categories/" + main + "?moveTo=" + UUID.randomUUID())
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].message").value("Categoria de destino não encontrada."));
		api.call(HttpMethod.GET, "/categories/" + main).andExpect(status().isOk());

		api.call(HttpMethod.DELETE, "/categories/" + main + "?moveTo=" + target).andExpect(status().isNoContent());

		api.call(HttpMethod.GET, "/categories/" + main).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.detail").value("Categoria não encontrada."));
		api.call(HttpMethod.GET, "/categories/" + sub).andExpect(status().isOk()).andExpect(jsonPath("$.parentId").doesNotExist());
		api.call(HttpMethod.DELETE, "/categories/" + sub).andExpect(status().isNoContent());
	}

	@Test
	void invalidBodiesAreRejected() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/categories", category(" ", "EXPENSE", null))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].message").value("Informe o nome da categoria."));
		api.call(HttpMethod.POST, "/categories", category("x", "SYSTEM", null)).andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/categories", Map.of("name", "x", "kind", "EXPENSE")).andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/categories", Map.of("name", "x", "kind", "EXPENSE", "color", "c".repeat(33), "icon", "i"))
			.andExpect(status().isBadRequest());
	}

	@Test
	void workspaceCannotReadChangeOrDeleteAnotherWorkspacesCategory() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport intruder = user();
		String id = owner.create("/categories", category("Private", "EXPENSE", null));
		String path = "/categories/" + id;

		intruder.call(HttpMethod.GET, path).andExpect(status().isNotFound());
		intruder.call(HttpMethod.PUT, path, category("Hacked", "EXPENSE", null)).andExpect(status().isNotFound());
		intruder.call(HttpMethod.PATCH, path, Map.of("archived", true)).andExpect(status().isNotFound());
		intruder.call(HttpMethod.DELETE, path).andExpect(status().isNotFound());
		// nor can it be used as a parent or a destination
		intruder.call(HttpMethod.POST, "/categories", category("Sub", "EXPENSE", id)).andExpect(status().isBadRequest());
		String own = intruder.create("/categories", category("Own", "EXPENSE", null));
		intruder.call(HttpMethod.DELETE, "/categories/" + own + "?moveTo=" + id).andExpect(status().isBadRequest());

		owner.call(HttpMethod.GET, path).andExpect(jsonPath("$.name").value("Private")).andExpect(jsonPath("$.archived").value(false));
		// each workspace gets its own system categories, with different ids
		assertThat(intruder.read(intruder.call(HttpMethod.GET, "/categories"), "/0/id"))
			.isNotEqualTo(owner.read(owner.call(HttpMethod.GET, "/categories"), "/0/id"));
	}

}
