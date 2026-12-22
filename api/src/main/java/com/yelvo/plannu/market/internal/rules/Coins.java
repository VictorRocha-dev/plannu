package com.yelvo.plannu.market.internal.rules;

import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.QuotedClass;
import java.util.List;

/**
 * Coins shown before anything is typed, the largest first (web/src/config/crypto.ts). Each one answers on Yahoo as
 * SYMBOL-USD; the others are found by the search.
 */
public final class Coins {

	private static final String[][] LISTED = {
		{"BTC", "Bitcoin"}, {"ETH", "Ethereum"}, {"USDT", "Tether"}, {"XRP", "XRP"}, {"BNB", "BNB"}, {"SOL", "Solana"},
		{"USDC", "USD Coin"}, {"DOGE", "Dogecoin"}, {"TRX", "TRON"}, {"ADA", "Cardano"}, {"LINK", "Chainlink"},
		{"AVAX", "Avalanche"}, {"XLM", "Stellar"}, {"BCH", "Bitcoin Cash"}, {"HBAR", "Hedera"}, {"LTC", "Litecoin"},
		{"SHIB", "Shiba Inu"}, {"DOT", "Polkadot"}, {"XMR", "Monero"}, {"AAVE", "Aave"}, {"NEAR", "NEAR Protocol"},
		{"ETC", "Ethereum Classic"}, {"ATOM", "Cosmos"}, {"ALGO", "Algorand"}, {"FIL", "Filecoin"}, {"ARB", "Arbitrum"},
		{"OP", "Optimism"}};

	private Coins() {
	}

	public static List<MarketAsset> listed() {
		return java.util.Arrays.stream(LISTED)
			.map(c -> new MarketAsset(c[0], c[1], QuotedClass.CRYPTO, null, null, null)).toList();
	}

}
