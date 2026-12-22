package com.yelvo.plannu.investments.internal.entities;

import jakarta.persistence.Embeddable;
import java.util.UUID;

@Embeddable
public record WatchFolderItemId(UUID folderId, UUID watchId) {
}
