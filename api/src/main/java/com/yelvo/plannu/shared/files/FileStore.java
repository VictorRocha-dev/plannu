package com.yelvo.plannu.shared.files;

import java.io.IOException;
import java.util.Optional;

/**
 * Where uploaded files live. Callers choose the key (never the client); the implementation decides what a key
 * becomes. Today a directory on the local disk; an S3 or OCI Object Storage implementation can replace it.
 */
public interface FileStore {

	/** Stores the content under the key, replacing what was there. */
	void put(String key, byte[] content) throws IOException;

	/** @return the content, or empty when there is no file under the key */
	Optional<byte[]> get(String key) throws IOException;

	/** Removes the file; a key without file is not an error. */
	void delete(String key) throws IOException;

}
