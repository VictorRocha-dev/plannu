package com.yelvo.plannu.investments.internal.rules;

/**
 * Thrown when a file or what came from the browser does not have the expected shape. The message is for the person.
 */
public class ImportFormatException extends RuntimeException {

	public ImportFormatException(String message) {
		super(message);
	}

}
