package com.yelvo.plannu.shared.files;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Keeps files in a directory (plannu.files.dir). A key is a relative path made of plain segments ("a/b"): anything
 * that would leave the directory (.., absolute paths, backslashes, empty segments) is refused.
 */
@Component
class LocalFileStore implements FileStore {

	private final Path root;

	LocalFileStore(@Value("${plannu.files.dir:../.data/files}") String directory) {
		this.root = Path.of(directory).toAbsolutePath().normalize();
	}

	@Override
	public void put(String key, byte[] content) throws IOException {
		Path target = resolve(key);
		Files.createDirectories(target.getParent());
		// Written beside the target and moved into place, so a reader never sees half a file.
		Path temporary = target.resolveSibling(target.getFileName() + "." + UUID.randomUUID() + ".part");
		try {
			Files.write(temporary, content);
			Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING);
		}
		finally {
			Files.deleteIfExists(temporary);
		}
	}

	@Override
	public Optional<byte[]> get(String key) throws IOException {
		Path source = resolve(key);
		return Files.isRegularFile(source) ? Optional.of(Files.readAllBytes(source)) : Optional.empty();
	}

	@Override
	public Optional<InputStream> open(String key) throws IOException {
		Path source = resolve(key);
		return Files.isRegularFile(source) ? Optional.of(Files.newInputStream(source)) : Optional.empty();
	}

	@Override
	public void delete(String key) throws IOException {
		Files.deleteIfExists(resolve(key));
	}

	private Path resolve(String key) {
		if (key == null || key.isEmpty() || key.startsWith("/") || key.contains("\\") || key.contains("\0")) {
			throw new IllegalArgumentException("Invalid file key");
		}
		for (String segment : key.split("/", -1)) {
			if (segment.isEmpty() || segment.equals(".") || segment.equals("..")) {
				throw new IllegalArgumentException("Invalid file key");
			}
		}
		Path path = root.resolve(key).normalize();
		if (!path.startsWith(root)) {
			throw new IllegalArgumentException("Invalid file key");
		}
		return path;
	}

}
