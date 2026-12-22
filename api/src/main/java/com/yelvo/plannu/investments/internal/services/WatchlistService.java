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
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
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
	/** Each favorite is a price asked of a provider on the visits to the list, so the list is not left to grow without a bound. */
	static final String MAX_FAVORITES = "${plannu.limits.favorites:500}";

	private final WatchlistRepository favorites;
	private final WatchFolderRepository folders;
	private final WatchFolderItemRepository links;
	private final MarketData market;
	private final TransactionTemplate readOnly;
	private final int maxFavorites;

	WatchlistService(WatchlistRepository favorites, WatchFolderRepository folders, WatchFolderItemRepository links, MarketData market,
			PlatformTransactionManager transactionManager, @Value(MAX_FAVORITES) int maxFavorites) {
		this.maxFavorites = maxFavorites;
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
			// The folders of each favorite, found once: filtering every link for every favorite grows with both.
			Map<UUID, List<UUID>> foldersOf = new HashMap<>();
			for (WatchFolderItem link : links.links()) {
				foldersOf.computeIfAbsent(link.id.watchId(), k -> new ArrayList<>()).add(link.id.folderId());
			}
			return new WatchlistResponse(folders.ordered().stream().map(f -> new WatchlistResponse.Folder(f.id, f.name)).toList(),
				rows.stream().map(r -> {
					StoredQuote quote = quotes.get(new QuotedAsset(r.assetClass, r.symbol).quoteKey());
					return new WatchlistResponse.Favorite(r.id, r.assetClass, r.symbol, r.name,
						foldersOf.getOrDefault(r.id, List.of()),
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
		return favorites.findByAssetClassAndSymbol(assetClass, symbol).map(f -> f.id).orElseGet(() -> {
			if (favorites.count() >= maxFavorites) {
				throw ProblemException.invalid("symbol", "Você chegou ao limite de " + maxFavorites + " favoritos. Remova os que não acompanha mais.");
			}
			return favorites.saveAndFlush(new WatchlistItem(assetClass, symbol, clean.isEmpty() ? symbol : clean)).id;
		});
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
