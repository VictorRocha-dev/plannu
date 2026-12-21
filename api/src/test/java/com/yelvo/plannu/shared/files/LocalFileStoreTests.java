package com.yelvo.plannu.shared.files;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class LocalFileStoreTests {

	@TempDir
	Path directory;

	private LocalFileStore store;

	@BeforeEach
	void createStore() {
		store = new LocalFileStore(directory.resolve("files").toString());
	}

	@Test
	void keepsAndReturnsWhatWasPutAndReplacesIt() throws IOException {
		store.put("workspace/file", new byte[] {1, 2, 3});
		assertThat(store.get("workspace/file")).contains(new byte[] {1, 2, 3});

		store.put("workspace/file", new byte[] {9});
		assertThat(store.get("workspace/file")).contains(new byte[] {9});
		try (var left = Files.list(directory.resolve("files/workspace"))) {
			assertThat(left).hasSize(1);
		}
	}

	@Test
	void aMissingFileIsEmptyAndDeletingItIsNotAnError() throws IOException {
		assertThat(store.get("nothing/here")).isEmpty();
		store.delete("nothing/here");

		store.put("a/b", new byte[] {1});
		store.delete("a/b");
		assertThat(store.get("a/b")).isEmpty();
	}

	@Test
	void refusesKeysThatCouldLeaveTheDirectory() {
		for (String key : new String[] {"../outside", "a/../../outside", "/absolute", "a//b", "a/./b", "a\\b", "", "a/", ".."}) {
			assertThatThrownBy(() -> store.put(key, new byte[] {1})).as(key).isInstanceOf(IllegalArgumentException.class);
			assertThatThrownBy(() -> store.get(key)).as(key).isInstanceOf(IllegalArgumentException.class);
			assertThatThrownBy(() -> store.delete(key)).as(key).isInstanceOf(IllegalArgumentException.class);
		}
		assertThatThrownBy(() -> store.put(null, new byte[] {1})).isInstanceOf(IllegalArgumentException.class);
		assertThat(directory.resolve("outside")).doesNotExist();
	}

}
