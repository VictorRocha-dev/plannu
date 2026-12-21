package com.yelvo.plannu.ledger.internal.rules;

import java.util.List;

/**
 * The file types a transaction accepts as attachment, with the extensions each may carry.
 */
public enum AttachmentMime {

	PNG("image/png", List.of("png")),
	JPEG("image/jpeg", List.of("jpg", "jpeg")),
	WEBP("image/webp", List.of("webp")),
	HEIC("image/heic", List.of("heic", "heif")),
	PDF("application/pdf", List.of("pdf"));

	private final String value;
	private final List<String> extensions;

	AttachmentMime(String value, List<String> extensions) {
		this.value = value;
		this.extensions = extensions;
	}

	public String value() {
		return value;
	}

	List<String> extensions() {
		return extensions;
	}

}
