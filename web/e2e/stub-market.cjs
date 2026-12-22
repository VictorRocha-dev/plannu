// Preloaded into the e2e server (NODE_OPTIONS --require, see serve-api.mjs). The app has no switch to turn its quote providers
// off, so the outgoing fetch of the server is answered here for the three providers and the logo hosts, with fixed data.
// Anything else (the Spring API, for example) goes through untouched. Never reaches brapi, Yahoo, BCB or any CDN.
const original = globalThis.fetch;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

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
  const days = /range=(1d)/.test(query) ? 1 : 30;
  const now = Math.floor(Date.now() / 1000);
  const timestamp = Array.from({ length: days }, (_, i) => now - (days - i) * 86400);
  return json({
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
  });
}

globalThis.fetch = async function stubbedFetch(input, init) {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return original(input, init);
  }
  if (url.hostname === "brapi.dev") return json({ stocks: STOCKS, totalPages: 1 });
  if (url.hostname === "query2.finance.yahoo.com") {
    return json({ quotes: [{ quoteType: "CRYPTOCURRENCY", symbol: "BTC-USD", longname: "Bitcoin USD" }] });
  }
  if (url.hostname === "query1.finance.yahoo.com") {
    const symbol = decodeURIComponent(url.pathname.split("/").pop() ?? "").replace(/\.SA$/, "");
    return chart(symbol, url.search);
  }
  if (url.hostname === "api.bcb.gov.br") return new Response("[]", { status: 404 });
  if (url.hostname === "icons.brapi.dev" || url.hostname === "cdn.jsdelivr.net") return new Response(null, { status: 404 });
  return original(input, init);
};
