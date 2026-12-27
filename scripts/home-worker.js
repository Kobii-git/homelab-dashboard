// The production build prepends the exact entry paths and their SHA-256 digests.
const prefix = "homelab-home-";
const name = prefix + build.version;
const assets = new Set(build.files.map(file => file.path));

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const responses = await Promise.all(build.files.map(async ({ path, integrity }) => {
      const response = await fetch(path, { credentials: "omit", redirect: "error", integrity });
      const policy = response.headers.get("Cache-Control") ?? "";
      if (response.status !== 200 || !policy.includes("immutable") || !policy.includes("public")) {
        throw new Error("Home files unavailable");
      }
      return { path, response };
    }));
    const cache = await caches.open(name);
    await Promise.all(responses.map(({ path, response }) => cache.put(path, response)));
    // Existing tabs retain their rendered UI and any drafts until an explicit reload.
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== name && /^homelab-home-[a-f0-9]{64}$/.test(key)) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// Registration alone does not guarantee that storage still holds every entry
// file. Report only readiness for this worker's public build.
self.addEventListener("message", event => {
  const port = event.ports[0];
  if (event.data !== "home-startup-ready" || !port) return;
  event.waitUntil((async () => {
    try {
      for (const path of assets) {
        if (!await caches.match(path, { cacheName: name })) return port.postMessage(false);
      }
      port.postMessage(true);
    } catch {
      port.postMessage(false);
    }
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("Range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.search) return;
  const home = request.mode === "navigate" && request.destination === "document" && url.pathname === "/";
  if (!home && !assets.has(url.pathname)) return;
  event.respondWith((async () => {
    const stored = await caches.match(home ? build.shell : url.pathname, { cacheName: name }).catch(() => null);
    if (!stored) return fetch(request);
    if (!home) return stored;
    // Keep the server's CSP and all other response protections on local navigation.
    const headers = new Headers(stored.headers);
    headers.set("Cache-Control", "no-store");
    headers.delete("Content-Encoding");
    headers.delete("Content-Length");
    return new Response(stored.body, { headers });
  })());
});
