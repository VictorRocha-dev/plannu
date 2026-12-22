// Preloaded into the e2e server (NODE_OPTIONS --require, see serve-api.mjs). The quotes come from the Spring API, which has its own
// local market server (market-server.mjs); what the Next server still fetches itself are the logos of the assets (app/api/market/logo),
// answered here with 404 so the suite never reaches icons.brapi.dev or cdn.jsdelivr.net. Anything else (the API, for example)
// goes through untouched.
const original = globalThis.fetch;

globalThis.fetch = async function stubbedFetch(input, init) {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let host = "";
  try {
    host = new URL(raw).hostname;
  } catch {
    return original(input, init);
  }
  if (host === "icons.brapi.dev" || host === "cdn.jsdelivr.net") return new Response(null, { status: 404 });
  return original(input, init);
};
