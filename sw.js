/* Trieu's Note service worker: open the apps with a weak or no connection (e.g. on the ward).
   - Pages (HTML): network first, the cached copy when offline, so a new release shows up at once when online.
   - Versioned files (?v=…, procedures data.<hash>.json / docs.<hash>.json, pinned CDN libraries, fonts): cache first.
   - Everything else is not touched: market data (data/*.json, the Finance app keeps its own copy), Supabase, Groq,
     Google, PNJ… always go to the network.
   The cache name follows the release (the v= below is bumped with every release), older caches are deleted. */
const VERSION = "v=3.27.0";
const CACHE = "tn-" + VERSION;
const CDN = /^(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

async function put(req, res) {
  if (res && res.ok) { const c = await caches.open(CACHE); await c.put(req, res.clone()); }
  return res;
}
async function networkFirst(req) {
  // GitHub Pages lets the browser keep a page for 10 minutes: ask the server, else a new release shows up late
  try { return await put(req, await fetch(req, { cache: "no-cache" })); }
  catch (e) { return (await caches.match(req, { ignoreSearch: req.mode === "navigate" })) || Promise.reject(e); }
}
async function cacheFirst(req) {
  return (await caches.match(req)) || put(req, await fetch(req));
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);
  if (u.origin === location.origin) {
    if (u.pathname.includes("/data/") || u.pathname.endsWith("/sw.js")) return;
    if (req.mode === "navigate" || u.pathname.endsWith(".html") || u.pathname.endsWith("/")) return e.respondWith(networkFirst(req));
    if (/[?&]v=/.test(u.search) || /\/(data|docs)\.[0-9a-f]{10}\.json$/.test(u.pathname)) return e.respondWith(cacheFirst(req));
    return e.respondWith(networkFirst(req));
  }
  if (CDN.test(u.hostname)) e.respondWith(cacheFirst(req));
});
