package com.yelvo.plannu.shared.web;

/**
 * One invalid field of a request, listed under "errors" in a 400 problem+json.
 */
public record FieldProblem(String field, String message) {
}
