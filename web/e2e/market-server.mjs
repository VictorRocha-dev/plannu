// A local server for the E2E harness, only node:http. It answers, with fixed data, the paths the API calls on brapi, Yahoo and the
// Banco Central, so the real HttpMarketDataProvider runs without reaching any of them. The API is pointed here through the
// PLANNU_MARKET_*_URL variables (all four can be the same base: the paths do not overlap). The data is the same as stub-market.cjs.
//   /api/quote/list                     brapi: the list of the B3
//   /v1/finance/search                  Yahoo: coin search
//   /v8/finance/chart/<symbol>          Yahoo: quote and history
//   /dados/serie/bcdata.sgs.<n>/dados   Banco Central: no rates published (404, which the provider reads as an empty period)
import { createServer } from "node:http";

const STOCKS = [
  { stock: "PETR4", name: "PETROBRAS PN", close: 40, change: 1.5, type: "stock", subType: "stock", subsector: "Petróleo" },
  { stock: "VALE3", name: "VALE ON", close: 60, change: -0.5, type: "stock", subType: "stock", subsector: "Mineração" },
  { stock: "HGLG11", name: "CSHG LOGISTICA FUNDO DE INVESTIMENTO IMOBILIARIO", close: 150, change: 0.2, type: "fund", subType: "fii", subsector: "Logística" },
  { stock: "BOVA11", name: "ISHARES IBOVESPA", close: 120, change: 0.1, type: "fund", subType: "etf", subsector: null },
];
const PRICES = { PETR4: 40, VALE3: 60, HGLG11: 150, BOVA11: 120, "BTC-USD": 100000, "USDBRL=X": 5, "^BVSP": 130000 };

// A fixed Thursday at noon in Sao Paulo, so the quote never depends on the day the suite runs.
const MARKET_TIME = Date.UTC(2026, 5, 18, 15, 0, 0) / 1000;

function chart(symbol, query) {
  const price = PRICES[symbol] ?? 10;
  const days = /range=1d(&|$)/.test(query) ? 1 : 30;
  const now = Math.floor(Date.now() / 1000);
  const timestamp = Array.from({ length: days }, (_, i) => now - (days - i) * 86400);
  return {
    chart: {
      result: [
        {
          meta: { regularMarketPrice: price, chartPreviousClose: price, regularMarketTime: MARKET_TIME },
          timestamp,
          indicators: { quote: [{ close: timestamp.map(() => price) }] },
          events: {},
        },
      ],
    },
  };
}

function answer(url) {
  const path = url.pathname;
  if (path === "/api/quote/list") return { status: 200, body: { stocks: STOCKS, totalPages: 1 } };
  if (path === "/v1/finance/search") {
    return { status: 200, body: { quotes: [{ quoteType: "CRYPTOCURRENCY", symbol: "BTC-USD", longname: "Bitcoin USD" }] } };
  }
  if (path.startsWith("/v8/finance/chart/")) {
    const symbol = decodeURIComponent(path.slice("/v8/finance/chart/".length)).replace(/\.SA$/, "");
    return { status: 200, body: chart(symbol, url.search) };
  }
  if (path.startsWith("/dados/serie/")) return { status: 404, body: [] };
  return { status: 404, body: { error: "not found" } };
}

/** Starts the server on 127.0.0.1; `port` 0 picks a free one. Returns { url, close }. */
export async function startMarketServer({ port = 0 } = {}) {
  const server = createServer((req, res) => {
    const { status, body } = answer(new URL(req.url ?? "/", "http://127.0.0.1"));
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections?.(); }),
  };
}
