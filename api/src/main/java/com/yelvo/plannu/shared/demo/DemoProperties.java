package com.yelvo.plannu.shared.demo;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The settings of {@code plannu.demo.*}: the public demo of the product, an example account the landing page opens
 * without sign-up. Off by default, so a server you host yourself has no demo and no demo door.
 *
 * @param enabled false: nobody is the demo identity (a token of its client is refused) and nothing is seeded
 * @param clientId the Keycloak client the web app asks the demo token from; a token whose {@code azp} is this client is
 *        the demo identity, whatever its subject says
 */
@ConfigurationProperties("plannu.demo")
public record DemoProperties(@DefaultValue("false") boolean enabled, @DefaultValue("plannu-demo") String clientId) {
}
