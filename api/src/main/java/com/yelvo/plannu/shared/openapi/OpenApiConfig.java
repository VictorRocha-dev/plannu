package com.yelvo.plannu.shared.openapi;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Describes the API in the OpenAPI document served at /v3/api-docs and shown by Swagger UI at /swagger-ui.html.
 * Every operation needs the Keycloak access token, sent as a Bearer token.
 */
@Configuration(proxyBeanMethods = false)
class OpenApiConfig {

	private static final String BEARER = "bearer";

	@Bean
	OpenAPI plannuOpenApi() {
		return new OpenAPI()
			.info(new Info()
				.title("Plannu API")
				.description("Personal finance: accounts, cards and bills, transactions, budget, reserve and reports.")
				.version("v1")
				.license(new License().name("To be defined")))
			.components(new Components().addSecuritySchemes(BEARER, new SecurityScheme()
				.type(SecurityScheme.Type.HTTP)
				.scheme("bearer")
				.bearerFormat("JWT")))
			.addSecurityItem(new SecurityRequirement().addList(BEARER));
	}

}
