package com.yelvo.plannu.ledger.internal.services;

import com.yelvo.plannu.identity.CurrentWorkspace;
import com.yelvo.plannu.ledger.internal.dto.AttachmentResponse;
import com.yelvo.plannu.ledger.internal.entities.Attachment;
import com.yelvo.plannu.ledger.internal.repositories.AttachmentRepository;
import com.yelvo.plannu.ledger.internal.rules.AttachmentMime;
import com.yelvo.plannu.ledger.internal.rules.Attachments;
import com.yelvo.plannu.shared.files.FileStore;
import com.yelvo.plannu.shared.web.ProblemException;
import java.io.IOException;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Files of a transaction. The metadata is in the database, the content in the FileStore under a key the server
 * generates; the name the client sends is only ever a label, cleaned by Attachments.safeName.
 */
@Service
@Transactional
public class AttachmentService {

	private static final Logger log = LoggerFactory.getLogger(AttachmentService.class);
	private static final String TRANSACTION_NOT_FOUND = "Lançamento não encontrado.";

	/** A file with its name, media type and content, to be served (the entity stays in the service). */
	public record StoredFile(String name, String mime, byte[] content) {
	}

	private final AttachmentRepository attachments;
	private final FileStore files;
	private final CurrentWorkspace workspace;

	AttachmentService(AttachmentRepository attachments, FileStore files, CurrentWorkspace workspace) {
		this.attachments = attachments;
		this.files = files;
		this.workspace = workspace;
	}

	@Transactional(readOnly = true)
	public List<AttachmentResponse> list(UUID transactionId) {
		requireTransaction(transactionId);
		return attachments.findByTransactionIdOrderByCreatedAtAscIdAsc(transactionId).stream()
			.map(AttachmentResponse::from).toList();
	}

	/** Saves one file on a transaction. The type comes from the content, and the limit is checked under a lock. */
	public AttachmentResponse add(UUID transactionId, String clientName, byte[] content) {
		if (content.length == 0) {
			throw ProblemException.invalid(Attachments.ERROR_EMPTY);
		}
		if (content.length > Attachments.MAX_BYTES) {
			throw ProblemException.invalid(Attachments.ERROR_SIZE);
		}
		AttachmentMime mime = Attachments.typeOf(content)
			.orElseThrow(() -> ProblemException.invalid(Attachments.ERROR_TYPE));
		attachments.lockTransaction(transactionId).orElseThrow(() -> ProblemException.notFound(TRANSACTION_NOT_FOUND));
		if (attachments.countByTransactionId(transactionId) >= Attachments.MAX_PER_TRANSACTION) {
			throw ProblemException.invalid(Attachments.ERROR_COUNT);
		}
		Attachment attachment = new Attachment(transactionId, Attachments.safeName(clientName, mime), mime.value(),
			content.length);
		attachment.storageKey = workspace.require().id() + "/" + UUID.randomUUID();
		attachments.saveAndFlush(attachment);
		try {
			files.put(attachment.storageKey, content);
		}
		catch (IOException e) {
			throw new IllegalStateException("Could not store the attachment", e);
		}
		deleteFilesAfterRollback(List.of(attachment.storageKey));
		return AttachmentResponse.from(attachment);
	}

	@Transactional(readOnly = true)
	public StoredFile get(UUID id) {
		Attachment attachment = attachments.findById(id)
			.orElseThrow(() -> ProblemException.notFound("Anexo não encontrado."));
		try {
			byte[] content = files.get(attachment.storageKey).orElse(null);
			if (content == null) {
				log.error("Attachment {} has no file in the store", id);
				throw ProblemException.notFound("Anexo não encontrado.");
			}
			return new StoredFile(attachment.name, attachment.mime, content);
		}
		catch (IOException e) {
			throw new IllegalStateException("Could not read the attachment", e);
		}
	}

	/** Removes files of one transaction; ids of another one are ignored. */
	public void delete(UUID transactionId, Collection<UUID> ids) {
		requireTransaction(transactionId);
		List<Attachment> found = attachments.findByIdInAndTransactionId(ids, transactionId);
		attachments.deleteAll(found);
		deleteFilesAfterCommit(found.stream().map(a -> a.storageKey).toList());
	}

	/**
	 * Call before deleting transactions: their attachment rows go with them (ON DELETE CASCADE) and the files are
	 * removed once the deletion is committed.
	 */
	void forgetFilesOf(Collection<UUID> transactionIds) {
		if (transactionIds.isEmpty()) {
			return;
		}
		deleteFilesAfterCommit(attachments.findByTransactionIdIn(transactionIds).stream().map(a -> a.storageKey).toList());
	}

	private void requireTransaction(UUID transactionId) {
		attachments.findTransaction(transactionId).orElseThrow(() -> ProblemException.notFound(TRANSACTION_NOT_FOUND));
	}

	private void deleteFilesAfterCommit(List<String> keys) {
		if (keys.isEmpty()) {
			return;
		}
		TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
			@Override
			public void afterCommit() {
				deleteQuietly(keys);
			}
		});
	}

	private void deleteFilesAfterRollback(List<String> keys) {
		TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
			@Override
			public void afterCompletion(int status) {
				if (status != STATUS_COMMITTED) {
					deleteQuietly(keys);
				}
			}
		});
	}

	/** A file that cannot be removed is only an orphan on disk; it must not undo a committed change. */
	private void deleteQuietly(List<String> keys) {
		for (String key : keys) {
			try {
				files.delete(key);
			}
			catch (IOException | RuntimeException e) {
				log.warn("Could not remove stored file {}", key, e);
			}
		}
	}

}
