/* CaroColle service worker.
   - App shell (HTML/CSS/JS/icons/piece SVGs): cache-first.
   - puzzles.json: stale-capable runtime cache, first response wins so the
     large dataset never blocks first paint on repeat visits.
   - Navigations offline: serve the cached shell (index.html). */

const SHELL_CACHE = "carocolle-shell-v1";
const DATA_CACHE = "carocolle-data-v1";

const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => undefined),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== DATA_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isPuzzleData(request) {
  return new URL(request.url).pathname.endsWith("/puzzles.json");
}

async function handlePuzzleData(request) {
  const cache = await caches.open(DATA_CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) {
    // Refresh in the background so a later visit gets fresher data.
    fetch(request)
      .then((response) => {
        if (response.ok) cache.put(request, response.clone());
      })
      .catch(() => undefined);
    return cached;
  }
  const response = await fetch(request);
  if (response.ok) {
    cache.put(request, response.clone());
  }
  return response;
}

async function handleShellAsset(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    const cache = await caches.open(SHELL_CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(SHELL_CACHE);
        return (
          (await cache.match("./index.html")) ??
          (await cache.match("./")) ??
          Response.error()
        );
      }),
    );
    return;
  }

  if (isPuzzleData(request)) {
    event.respondWith(handlePuzzleData(request));
    return;
  }

  // hashed JS/CSS/fonts/images: cache-first is safe because filenames
  // change whenever content changes.
  event.respondWith(handleShellAsset(request));
});
