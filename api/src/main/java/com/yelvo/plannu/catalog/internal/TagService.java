package com.yelvo.plannu.catalog.internal;

import com.yelvo.plannu.shared.web.ProblemException;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
class TagService {

	private static final String NOT_FOUND = "Tag não encontrada.";
	private static final String DUPLICATE = "Já existe uma tag com esse nome.";

	private final TagRepository tags;

	TagService(TagRepository tags) {
		this.tags = tags;
	}

	List<TagResponse> list() {
		return tags.list().stream().map(TagResponse::from).toList();
	}

	TagResponse get(UUID id) {
		return TagResponse.from(find(id));
	}

	TagResponse create(TagRequest request) {
		String name = request.name().trim();
		rejectDuplicate(name, null);
		try {
			return TagResponse.from(tags.saveAndFlush(new Tag(name)));
		}
		catch (DataIntegrityViolationException e) {
			// Another request created the same name between the check and the insert.
			throw ProblemException.conflict(DUPLICATE);
		}
	}

	TagResponse update(UUID id, TagRequest request) {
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
		return TagResponse.from(tag);
	}

	void delete(UUID id) {
		// transaction_tags rows will go with the tag (ON DELETE CASCADE) once transactions are migrated (phase 3).
		tags.delete(find(id));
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
