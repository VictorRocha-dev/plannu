package com.yelvo.plannu.shared.web;

import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Error model of the API: every Spring MVC error, and every ErrorResponseException raised by a module, is rendered
 * as application/problem+json (RFC 9457).
 */
@RestControllerAdvice
class ProblemDetailsAdvice extends ResponseEntityExceptionHandler {
}
