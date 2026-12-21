package com.yelvo.plannu.catalog.internal.services;

import com.yelvo.plannu.catalog.TagLookup;
import com.yelvo.plannu.catalog.TagUsage;
import com.yelvo.plannu.catalog.internal.dto.TagRequest;
import com.yelvo.plannu.catalog.internal.dto.TagResponse;
import com.yelvo.plannu.catalog.internal.entities.Tag;
import com.yelvo.plannu.catalog.internal.repositories.TagRepository;
import com.yelvo.plannu.shared.web.ProblemException;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class TagService implements TagLookup {

	private static final String NOT_FOUND = "Tag não encontrada.";
	private static final String DUPLICATE = "Já existe uma tag com esse nome.";

	private final TagRepository tags;
	private final TagUsage usage;

	TagService(TagRepository tags, TagUsage usage) {
		this.tags = tags;
		this.usage = usage;
	}

	public List<TagResponse> list() {
		List<Tag> found = tags.list();
		Map<UUID, Long> counts = usage.counts(found.stream().map(t -> t.id).toList());
		return found.stream().map(t -> TagResponse.from(t, counts.getOrDefault(t.id, 0L))).toList();
	}

	public TagResponse get(UUID id) {
		return respond(find(id));
	}

	public TagResponse create(TagRequest request) {
		String name = request.name().trim();
		rejectDuplicate(name, null);
		try {
			return respond(tags.saveAndFlush(new Tag(name)));
		}
		catch (DataIntegrityViolationException e) {
			// Another request created the same name between the check and the insert.
			throw ProblemException.conflict(DUPLICATE);
		}
	}

	public TagResponse update(UUID id, TagRequest request) {
		Tag tag = find(id);
		String name = request.name().trim();
		rejectDuplicate(name, id);
		tag.name = name;
		try {
			tags.flush();
		}
		catch (DataIntegrityViolationException e) {
			throw ProblemException.conflict(DUPLICATE);
		}
		return respond(tag);
	}

	public void delete(UUID id) {
		// The transaction_tags rows of the tag go with it (ON DELETE CASCADE).
		tags.delete(find(id));
	}

	@Override
	public List<UUID> resolve(Collection<UUID> ids, Collection<String> names) {
		LinkedHashSet<UUID> resolved = new LinkedHashSet<>();
		for (UUID id : ids) {
			if (!tags.existsById(id)) {
				throw ProblemException.invalid("tagIds", NOT_FOUND);
			}
			resolved.add(id);
		}
		for (String raw : names) {
			String name = raw.trim();
			if (name.isEmpty()) {
				continue;
			}
			resolved.add(tags.findByNameIgnoreCase(name).map(found -> found.id)
				.orElseGet(() -> tags.saveAndFlush(new Tag(name)).id));
		}
		return List.copyOf(resolved);
	}

	private TagResponse respond(Tag tag) {
		return TagResponse.from(tag, usage.counts(List.of(tag.id)).getOrDefault(tag.id, 0L));
	}

	private Tag find(UUID id) {
		return tags.findById(id).orElseThrow(() -> ProblemException.notFound(NOT_FOUND));
	}

	private void rejectDuplicate(String name, UUID selfId) {
		tags.findByNameIgnoreCase(name).filter(other -> !other.id.equals(selfId)).ifPresent(other -> {
			throw ProblemException.conflict(DUPLICATE);
		});
	}

}
