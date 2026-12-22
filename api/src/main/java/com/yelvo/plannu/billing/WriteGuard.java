package com.yelvo.plannu.billing;

/**
 * Lets an entry point that is not a REST mapping (the MCP endpoint, where every call is a POST) ask the same question the
 * write interceptor asks: may this account change data now?
 */
public interface WriteGuard {

	/**
	 * @throws org.springframework.web.ErrorResponseException 402 problem+json when the subscription only allows reading
	 */
	void requireFullAccess();

}
