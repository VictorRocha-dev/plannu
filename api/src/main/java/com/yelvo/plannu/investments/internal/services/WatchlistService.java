package com.yelvo.plannu.investments.internal.services;

import com.yelvo.plannu.investments.internal.dto.WatchlistResponse;
import com.yelvo.plannu.investments.internal.entities.WatchFolder;
import com.yelvo.plannu.investments.internal.entities.WatchFolderItem;
import com.yelvo.plannu.investments.internal.entities.WatchlistItem;
import com.yelvo.plannu.investments.internal.repositories.WatchFolderItemRepository;
import com.yelvo.plannu.investments.internal.repositories.WatchFolderRepository;
import com.yelvo.plannu.investments.internal.repositories.WatchlistRepository;
import com.yelvo.plannu.investments.internal.rules.Positions;
import com.yelvo.plannu.market.MarketData;
import com.yelvo.plannu.market.QuotedAsset;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.StoredQuote;
import com.yelvo.plannu.shared.web.ProblemException;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Favorites: papers and coins the person follows, with or without investing, in folders of their own. Port of
 * web/src/server/watchlist.ts.
 */
@Service
@Transactional
public class WatchlistService {

	private static final int MAX_NAME = 60;

	private final WatchlistRepository favorites;
	private final WatchFolderRepository folders;
	private final WatchFolderItemRepository links;
	private final MarketData market;
	private final TransactionTemplate readOnly;

	WatchlistService(WatchlistRepository favorites, WatchFolderRepository folders, WatchFolderItemRepository links, MarketData market,
			PlatformTransactionManager transactionManager) {
		this.favorites = favorites;
		this.folders = folders;
		this.links = links;
		this.market = market;
		this.readOnly = new TransactionTemplate(transactionManager);
		this.readOnly.setReadOnly(true);
	}

	/**
	 * Newest first. With {@code refresh} it asks the market for prices that are missing or old: the providers are asked
	 * outside any transaction (a slow one would hold a connection), between two short read transactions.
	 */
	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	public WatchlistResponse read(boolean refresh) {
		List<WatchlistItem> rows = readOnly.execute(status -> favorites.newestFirst());
		Map<String, StoredQuote> quotes = market.quotes(rows.stream().map(r -> new QuotedAsset(r.assetClass, r.symbol)).toList(), refresh);
		return readOnly.execute(status -> {
			List<WatchFolderItem> all = links.links();
			return new WatchlistResponse(folders.ordered().stream().map(f -> new WatchlistResponse.Folder(f.id, f.name)).toList(),
				rows.stream().map(r -> {
					StoredQuote quote = quotes.get(new QuotedAsset(r.assetClass, r.symbol).quoteKey());
					return new WatchlistResponse.Favorite(r.id, r.assetClass, r.symbol, r.name,
						all.stream().filter(l -> l.id.watchId().equals(r.id)).map(l -> l.id.folderId()).toList(),
						quote == null ? null : quote.data(), quote != null && quote.stale());
				}).toList());
		});
	}

	/** Adds a favorite, or gives back the one that already exists. */
	public UUID add(QuotedClass assetClass, String symbol, String name) {
		if (!Positions.isSymbol(symbol)) {
			throw ProblemException.invalid("symbol", "Escolha um investimento da busca.");
		}
		String stripped = name.strip();
		String clean = stripped.length() > MAX_NAME ? stripped.substring(0, MAX_NAME) : stripped;
		return favorites.findByAssetClassAndSymbol(assetClass, symbol).map(f -> f.id)
			.orElseGet(() -> favorites.saveAndFlush(new WatchlistItem(assetClass, symbol, clean.isEmpty() ? symbol : clean)).id);
	}

	public void remove(UUID id) {
		links.deleteOfWatch(id);
		favorites.deleteById(id);
	}

	public UUID createFolder(String name) {
		String clean = cleanName(name);
		if (folders.findByNameIgnoringCase(clean).isPresent()) {
			throw ProblemException.conflict("Já existe uma pasta com esse nome.");
		}
		return folders.saveAndFlush(new WatchFolder(clean, folders.nextPosition())).id;
	}

	public void renameFolder(UUID id, String name) {
		String clean = cleanName(name);
		if (folders.findByNameIgnoringCase(clean).filter(f -> !f.id.equals(id)).isPresent()) {
			throw ProblemException.conflict("Já existe uma pasta com esse nome.");
		}
		folders.findById(id).orElseThrow(() -> ProblemException.notFound("Pasta não encontrada.")).name = clean;
	}

	/** The favorites stay; only the folder goes. */
	public void deleteFolder(UUID id) {
		links.deleteOfFolder(id);
		folders.deleteById(id);
	}

	/** Replaces the folders of a favorite. */
	public void setFolders(UUID id, List<UUID> folderIds) {
		if (!favorites.existsById(id)) {
			throw ProblemException.notFound("Favorito não encontrado.");
		}
		LinkedHashSet<UUID> unique = new LinkedHashSet<>(folderIds);
		for (UUID folder : unique) {
			if (!folders.existsById(folder)) {
				throw ProblemException.invalid("folderIds", "Pasta não encontrada.");
			}
		}
		links.deleteOfWatch(id);
		links.saveAll(unique.stream().map(folder -> new WatchFolderItem(folder, id)).toList());
	}

	private static String cleanName(String name) {
		String clean = name.strip();
		clean = clean.length() > MAX_NAME ? clean.substring(0, MAX_NAME) : clean;
		if (clean.isEmpty()) {
			throw ProblemException.invalid("name", "Dê um nome à pasta.");
		}
		return clean;
	}

}
