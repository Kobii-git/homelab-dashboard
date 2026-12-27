import { readdir, writeFile } from "node:fs/promises";
import http from "node:http";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { defaultHomepage, type HomepageSnapshot } from "../../src/shared/homepage";

async function login(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill("admin");
  await page.getByLabel("Password").fill("e2e-admin-password");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("searchbox", { name: "Search Google" })).toBeVisible();
}
const settled = (page: Page) => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

test("public search works before the dashboard script arrives and keeps the selection through sign-in", async ({ page }) => {
  const loginResponse = await page.request.post("/api/auth/login", { data: { password: "e2e-admin-password" } });
  expect(loginResponse.ok()).toBe(true);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    localStorage.setItem("homelab-theme", "light");
    window.open = (url, target, features) => {
      document.title = JSON.stringify([url, target, features]);
      return null;
    };
  });
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/assets/index-*.js", async route => { await held; await route.continue(); });
  const reads: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/")) reads.push(path);
  });
  try {
    await page.goto("/", { waitUntil: "commit" });
    const search = page.getByRole("searchbox", { name: "Search Google" });
    await expect(search).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);
    await search.fill("a & b");
    await expect(page).toHaveTitle("Homelab Dashboard");
    await search.press("Enter");
    await expect(page).toHaveTitle(JSON.stringify(["https://www.google.com/search?q=a%20%26%20b", "_blank", "noopener,noreferrer"]));
    await search.press("Shift+ArrowLeft");
    const top = (await search.boundingBox())!.y;
    expect(reads).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    release();
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
    await expect(search).toHaveCount(1);
    await expect(search).toBeFocused();
    await expect(search).toHaveValue("a & b");
    expect(await search.evaluate((field: HTMLInputElement) => [field.selectionStart, field.selectionEnd])).toEqual([4, 5]);
    expect(Math.abs((await search.boundingBox())!.y - top)).toBeLessThan(16);
  } finally { release(); }
});

test("a failed early search download leaves the React search and sign-in usable", async ({ page }) => {
  let failed = false;
  await page.route("**/assets/search-*.js", route => { failed = true; return route.abort(); });
  await login(page);
  expect(failed).toBe(true);
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Search Google" });
  await expect(search).toHaveCount(1);
  await search.fill("still usable");
  await expect(search).toHaveValue("still usable");
});

test("cold startup keeps the public field through setup validation and retries both checks after failure", async ({ page }) => {
  expect((await page.request.post("/api/auth/login", { data: { password: "e2e-admin-password" } })).ok()).toBe(true);
  const reads: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/")) reads.push(path);
  });
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/setup/status", async route => {
    await held;
    await route.fulfill({ status: 503, json: { error: "Setup unavailable" } });
  }, { times: 1 });
  const me = page.waitForResponse("**/api/auth/me");
  try {
    await page.goto("/");
    expect((await me).ok()).toBe(true);
    await expect.poll(() => reads.includes("/api/setup/status")).toBe(true);
    const search = page.getByRole("searchbox", { name: "Search Google" });
    await page.locator("#early-home input").fill("cold search");
    await search.press("ArrowLeft");
    await settled(page);
    await expect(page.locator("#early-home input")).toBeFocused();
    await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);
    expect(reads.slice().sort()).toEqual(["/api/auth/me", "/api/setup/status"]);
    release();
    await expect(page.getByRole("heading", { name: "Dashboard unavailable" })).toBeVisible();
    await expect(page.locator("#early-home")).toHaveCount(0);
    await expect(search).toBeFocused();
    expect(await search.evaluate((field: HTMLInputElement) => field.selectionStart)).toBe(10);
    await expect(search).toHaveValue("cold search");
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
    await expect(search).toHaveValue("cold search");
    expect(reads.filter(path => path === "/api/auth/me")).toHaveLength(2);
    expect(reads.filter(path => path === "/api/setup/status")).toHaveLength(2);
  } finally { release(); }
});

test("returning to Operations never starts public Home search", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("homelab-dashboard-mode", "operations"));
  expect((await page.request.post("/api/auth/login", { data: { password: "e2e-admin-password" } })).ok()).toBe(true);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Lab Command Center" })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search Google" })).toHaveCount(0);
  expect(await page.evaluate(() => performance.getEntriesByName("home-search-ready", "mark").length)).toBe(0);
});

test("search is interactive during authentication and keeps the user's cursor when Home arrives", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const requested: string[] = [];
  page.on("request", request => requested.push(new URL(request.url()).pathname));
  await page.route("**/api/auth/me", async route => { await held; await route.continue(); });
  try {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.reload();
    const search = page.getByRole("searchbox", { name: "Search Google" });
    await expect(page.getByText("Loading", { exact: true })).toBeVisible();
    await search.fill("public draft");
    await search.press("ArrowLeft");
    await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);
    expect(requested.filter(p => ["/api/homepage", "/api/settings", "/api/dashboard/summary"].includes(p))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    release();
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue("public draft");
    expect(await search.evaluate(el => (el as HTMLInputElement).selectionStart)).toBe(11);
  } finally { release(); }
});

test("Home loads independently and defers Operations and Settings chunks", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let releaseHomepage!: () => void;
  const heldHomepage = new Promise<void>(resolve => { releaseHomepage = resolve; });
  let finished = false;
  const requests: string[] = [];
  page.on("request", request => requests.push(new URL(request.url()).pathname));
  await page.route("**/api/dashboard/summary", async route => {
    expect(route.request().headers().prefer).toBe("omit-bookmarks");
    await held; await route.continue(); finished = true;
  });
  await page.route("**/api/settings", async route => { await held; await route.continue(); });
  await page.route("**/api/homepage", async route => { await heldHomepage; await route.continue(); });
  try {
    await login(page);
    await expect(page.locator(".health-summary .health-indicator > span").filter({ hasText: "Loading service health" })).toBeVisible();
    const search = page.getByRole("searchbox", { name: "Search Google" });
    await search.fill("usable while homepage loads");
    await expect(page.getByRole("status").filter({ hasText: "Loading bookmarks and widgets" })).toBeVisible();
    expect(finished).toBe(false);
    expect(requests.filter(path => path === "/api/dashboard")).toHaveLength(0);
    expect(requests.some(path => /\/(DashboardConsole|SettingsHub|SettingsView|ServicesView|BookmarkManager|HomepagePreferences|DataBackups)-/.test(path))).toBe(false);
    releaseHomepage();
    await expect(page.getByRole("navigation", { name: "Bookmark folders" })).toBeVisible();
    await expect(search).toHaveValue("usable while homepage loads");
    await expect(search).toBeFocused();
    await page.getByRole("button", { name: "Operations", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Lab Command Center" })).toBeVisible();
    expect(requests.filter(path => path === "/api/dashboard")).toHaveLength(1);
  } finally { release(); releaseHomepage(); }
});

test("slow service icons leave capacity for another tab and failed icons release their slots", async ({ page, context }) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let pending = 0;
  let total = 0;
  let peak = 0;
  await page.route("**/api/resources/*/icon", async route => {
    total++;
    peak = Math.max(peak, ++pending);
    await held;
    pending--;
    await route.fulfill({ status: 404 });
  });
  try {
    await login(page);
    await expect.poll(() => pending).toBe(2);
    await expect(page.locator(".svc-card .svc-avatar").first()).toBeVisible();
    const second = await context.newPage();
    await second.route("**/api/resources/*/icon", route => route.fulfill({ status: 404 }));
    await second.goto("/");
    await expect(second.getByRole("navigation", { name: "Primary" })).toBeVisible();
    await second.close();
    expect(peak).toBe(2);
    release();
    await expect.poll(() => total).toBeGreaterThan(2);
  } finally { release(); }
});

test.describe(() => {
  // WebKit blocks workers for request interception. This test uses the real offline cache.
  test.use({ serviceWorkers: "allow" });

  test("offline startup confirmation requires every entry in the active worker cache", async ({ page }) => {
    await login(page);
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe("activated");
    const ready = () => page.evaluate(() => new Promise<boolean>(resolve => {
      const channel = new MessageChannel();
      channel.port1.onmessage = event => { channel.port1.close(); resolve(event.data); };
      navigator.serviceWorker.controller!.postMessage("home-startup-ready", [channel.port2]);
    }));
    expect(await ready()).toBe(true);
    await page.evaluate(async () => {
      const key = (await caches.keys()).find(key => key.startsWith("homelab-home-"))!;
      const cache = await caches.open(key);
      const css = (await cache.keys()).find(file => file.url.endsWith(".css"))!;
      await cache.delete(css);
    });
    expect(await ready()).toBe(false);
  });

  test("local startup keeps only public entry files and recovers from an offline reload", async ({ page, context }) => {
    await login(page);
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    const files = await page.evaluate(async () => {
      const keys = (await caches.keys()).filter(key => key.startsWith("homelab-home-"));
      return Promise.all(keys.map(async key => (await (await caches.open(key)).keys()).map(req => new URL(req.url).pathname)));
    });
    expect(files).toHaveLength(1);
    expect(files[0]).toHaveLength(4);
    expect(files[0]).toEqual(expect.arrayContaining([
      expect.stringMatching(/^\/assets\/start-[a-f0-9]{64}\.html$/),
      expect.stringMatching(/^\/assets\/search-[\w-]+\.js$/),
      expect.stringMatching(/^\/assets\/index-[\w-]+\.js$/),
      expect.stringMatching(/^\/assets\/index-[\w-]+\.css$/)
    ]));
    const root = await page.request.get("/");
    const manifest = await (await page.request.get("/manifest.webmanifest")).json();
    expect(manifest.start_url).toBe("/");
    for (const icon of manifest.icons) expect((await page.request.get(icon.src)).headers()["content-type"]).toContain("image/png");
    await context.setOffline(true);
    try {
      const local = await page.reload();
      expect(local?.fromServiceWorker()).toBe(true);
      for (const header of ["cache-control", "content-security-policy", "x-frame-options", "cross-origin-opener-policy", "cross-origin-embedder-policy"]) {
        expect(local?.headers()[header]).toBe(root.headers()[header]);
      }
      await expect(page.getByRole("heading", { name: "Dashboard unavailable" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Favorites", exact: true })).toHaveCount(0);
      await page.getByRole("searchbox").fill("query while disconnected");
      for (const path of ["/api/homepage", "/api/dashboard/summary", "/api/auth/me", "/status", "/?fresh=1"]) {
        expect(await page.evaluate(url => fetch(url).then(() => true, () => false), path)).toBe(false);
      }
    } finally { await context.setOffline(false); }
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
    await expect(page.getByRole("searchbox")).toHaveValue("query while disconnected");
    await page.getByTitle("Log out").click();
    await expect(page.getByRole("button", { name: "Unlock" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "Unlock" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);
    const fresh = await page.goto("/?fresh=1");
    expect(fresh?.fromServiceWorker()).toBe(false);
    await expect(page).toHaveURL(/\/$/);
  });
});

test("encrypted device favorites open after session validation while the homepage is loading", async ({ page, baseURL }) => {
  const storageKey = "homelab-device-favorites-v1";
  const origin = "https://dashboard.test";
  const bookmark = {
    id: "fixture-favorite", name: "Test favorite", url: "https://example.test/favorite",
    workspaceId: "home", favorite: true, deletedAt: null, notes: "", collectionId: null,
    readingState: "none", sortOrder: 0, updatedAt: "2025-01-01T00:00:00.000Z"
  } as const;
  const snapshot: HomepageSnapshot = { revision: 12, data: defaultHomepage(), bookmarks: [bookmark], assets: [] };
  let revision = snapshot.revision;
  let signedIn = true;
  let holdHomepage = false;
  let holdAuth = false;
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let releaseHomepage!: () => void;
  const heldHomepage = new Promise<void>(resolve => { releaseHomepage = resolve; });
  await page.request.post(new URL("/api/auth/login", baseURL).href, { data: { password: "e2e-admin-password" } });
  // Supply the HTTPS browser origin via interception. Server key issuance is tested separately.
  await page.route(`${origin}/**`, async route => {
    const { pathname, search, searchParams } = new URL(route.request().url());
    if (pathname === "/api/auth/me") {
      if (holdAuth) await held;
      return route.fulfill({ json: signedIn ? {
        authenticated: true, username: "admin", authSource: "env",
        ...(searchParams.has("deviceFavorites") ? { deviceFavorites: { revision, key: Buffer.alloc(32, 7).toString("base64") } } : {})
      } : { authenticated: false } });
    }
    if (pathname === "/api/homepage") {
      if (holdHomepage) await heldHomepage;
      return route.fulfill({ json: { ...snapshot, revision } });
    }
    if (pathname === "/api/config/revision") return route.fulfill({ json: { revision } });
    if (pathname.startsWith("/api/resources/") && pathname.endsWith("/icon")) return route.fulfill({ status: 404 });
    const response = await page.request.get(new URL(pathname + search, baseURL).href);
    return route.fulfill({ response });
  });
  const cache = () => page.evaluate(key => localStorage.getItem(key), storageKey);
  try {
    await page.goto(origin);
    await expect(page.getByRole("searchbox")).toBeVisible();
    expect(await cache()).toBeNull();
    await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Settings", exact: true }).click();
    const preference = page.getByRole("checkbox", { name: "Keep favorite bookmarks on this device" });
    await preference.press("Space");
    await expect(preference).toBeChecked();
    await expect.poll(cache).toContain("ciphertext");
    expect(await cache()).not.toContain(bookmark.name);
    expect(await cache()).not.toContain(bookmark.url);
    await preference.press("Space");
    await expect(preference).not.toBeChecked();
    expect(await cache()).toBeNull();
    await preference.press("Space");
    await expect(preference).toBeChecked();
    await expect.poll(cache).toContain("ciphertext");

    holdHomepage = true;
    holdAuth = true;
    await page.reload();
    const favorites = page.getByRole("button", { name: "Favorites", exact: true });
    await expect(page.getByText("Loading", { exact: true })).toBeVisible();
    await expect(favorites).toHaveCount(0);
    release();
    holdAuth = false;
    await favorites.press("ArrowDown");
    const link = page.getByRole("menuitem", { name: bookmark.name });
    await expect(link).toHaveAttribute("href", bookmark.url);
    await expect(page.getByRole("searchbox")).toBeVisible();
    await expect(page.getByText("Loading bookmarks and widgets…")).toBeVisible();

    revision += 1;
    await page.reload();
    await expect(page.getByRole("searchbox")).toBeVisible();
    await expect(favorites).toHaveCount(0);

    signedIn = false;
    await page.reload();
    await expect(page.getByRole("button", { name: "Unlock" })).toBeVisible();
    expect(await cache()).toBeNull();
  } finally {
    release();
    releaseHomepage();
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

test("refresh triggers deduplicate, unchanged configuration stays cached, and hidden pages pause", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("button", { name: "Show details for OPNsense Gateway" })).toBeVisible();
  await page.clock.install();
  const requests: string[] = [];
  page.on("request", request => { if (request.url().includes("/api/")) requests.push(new URL(request.url()).pathname); });
  const refreshed = page.waitForResponse(response => response.url().endsWith("/api/config/revision"));
  await page.evaluate(() => { window.dispatchEvent(new Event("focus")); window.dispatchEvent(new Event("online")); document.dispatchEvent(new Event("visibilitychange")); });
  await refreshed;
  await settled(page);
  expect(requests.filter(path => path === "/api/config/revision")).toHaveLength(1);
  expect(requests.filter(path => path === "/api/dashboard/summary")).toHaveLength(1);
  expect(requests.filter(path => ["/api/homepage", "/api/settings"].includes(path))).toEqual([]);
  requests.length = 0;
  await page.evaluate(() => Object.defineProperty(document, "hidden", { configurable: true, value: true }));
  await page.clock.fastForward(31_000);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  expect(requests).toEqual([]);
});

test("changed configuration fetches one shared snapshot and preserves note drafts", async ({ page }) => {
  await login(page);
  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByLabel("Workspace notes").fill("Keep this unsaved draft");
  const snapshot = await (await page.request.get("/api/homepage")).json();
  let snapshots = 0;
  await page.route("**/api/config/revision", route => route.fulfill({ json: { revision: snapshot.revision + 1 } }));
  await page.route("**/api/homepage", route => { snapshots += 1; return route.fulfill({ json: { ...snapshot, revision: snapshot.revision + 1 } }); });
  const changed = page.waitForResponse(response => response.url().endsWith("/api/homepage"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await changed;
  await expect(page.getByLabel("Workspace notes")).toHaveValue("Keep this unsaved draft");
  expect(snapshots).toBe(1);
});

test("update reload names unsaved editors, defaults to staying, and requires explicit discard", async ({ page }) => {
  await login(page);
  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByLabel("Workspace notes").fill("Protected reload draft");
  expect(await page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  })).toBe(true);
  await page.route("**/api/build", route => route.fulfill({ json: { version: "99.0.0", gitSha: "abcdef2", buildTime: null } }));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByRole("button", { name: "Reload for v99.0.0" }).click();
  const dialog = page.getByRole("dialog", { name: "Unsaved changes", exact: true });
  await expect(dialog).toContainText("Home notes");
  await expect(dialog.getByRole("button", { name: "Stay and save" })).toBeFocused();
  await dialog.getByRole("button", { name: "Stay and save" }).click();
  await expect(page.getByLabel("Workspace notes")).toHaveValue("Protected reload draft");
  await page.getByRole("button", { name: "Reload for v99.0.0" }).click();
  await page.unroute("**/api/build");
  await dialog.getByRole("button", { name: "Discard edits and reload" }).click();
  await expect(page.getByRole("searchbox", { name: "Search Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reload for v99.0.0" })).toHaveCount(0);
});

test("a settings refresh arriving after editing begins cannot replace the draft", async ({ page }) => {
  await login(page);
  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Integrations & system", exact: true }).click();
  const input = page.getByRole("combobox", { name: "Search engine", exact: true });
  await expect(input).toBeVisible();
  const saved = await (await page.request.get("/api/settings")).json();
  let release!: () => void;
  let started!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const pending = new Promise<void>(resolve => { started = resolve; });
  await page.route("**/api/config/revision", route => route.fulfill({ json: { revision: saved.revision + 1 } }));
  await page.route("**/api/settings", async route => {
    started(); await held;
    await route.fulfill({ json: { ...saved, revision: saved.revision + 1, dashboardUtilities: { ...saved.dashboardUtilities, searchEngine: "duckduckgo" } } });
  });
  try {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await pending;
    await input.selectOption("brave");
    await settled(page);
    const response = page.waitForResponse(item => item.url().endsWith("/api/settings"));
    release(); await response; await settled(page);
    await expect(input).toHaveValue("brave");
    await page.route("**/api/build", route => route.fulfill({ json: { version: "99.0.0", gitSha: "abcdef2", buildTime: null } }));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.getByRole("button", { name: "Reload for v99.0.0" }).click();
    await expect(page.getByRole("dialog", { name: "Unsaved changes" })).toContainText("System and integration settings");
    await page.getByRole("button", { name: "Stay and save" }).click();
    await expect(input).toHaveValue("brave");
  } finally { release(); }
});

test("missing lazy chunks offer a recoverable application reload", async ({ page }) => {
  await login(page);
  await page.route("**/assets/SettingsHub-*.js", route => route.abort());
  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "This view could not load" })).toBeVisible();
  await page.unroute("**/assets/SettingsHub-*.js");
  await page.getByRole("button", { name: "Reload application" }).click();
  await expect(page.getByRole("searchbox", { name: "Search Google" })).toBeVisible();
});

test("public assets cache and negotiate equivalent compressed representations", async ({ page, baseURL }) => {
  const html = await (await page.request.get("/")).text();
  const js = html.match(/src="(\/assets\/index-[\w-]+\.js)"/)![1];
  const search = html.match(/src="(\/assets\/search-[\w-]+\.js)"/)![1];
  const raw = (pathname: string, encoding: string, extra: Record<string, string> = {}) => new Promise<{ body: Buffer; headers: http.IncomingHttpHeaders; status: number }>((resolve, reject) => {
    http.get(new URL(pathname, baseURL), { headers: { "Accept-Encoding": encoding, ...extra } }, response => {
      const chunks: Buffer[] = [];
      response.on("data", chunk => chunks.push(Buffer.from(chunk)));
      response.on("end", () => resolve({ body: Buffer.concat(chunks), headers: response.headers, status: response.statusCode! }));
      response.on("error", reject);
    }).on("error", reject);
  });
  const identity = await raw(js, "identity");
  const early = await raw(search, "identity");
  expect(early.status).toBe(200);
  expect(early.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  expect(early.body.length).toBeLessThan(1024);
  // Keep the startup bundle below its size before the validation schemas were separated.
  expect(identity.body.length + early.body.length).toBeLessThan(404_329);
  expect(identity.body.toString()).not.toContain("Widgets must be unique");
  expect(identity.body.toString()).not.toContain("Duplicate timesheet weeks");
  expect(identity.body.toString()).not.toContain("Save bookmark");
  expect(identity.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  expect(identity.headers.vary?.toLowerCase()).toContain("accept-encoding");
  const conditionalJs = await raw(js, "identity", { "If-None-Match": String(identity.headers.etag) });
  expect(conditionalJs.status).toBe(304);
  expect(conditionalJs.headers["cache-control"]).toBe(identity.headers["cache-control"]);
  const partial = await raw(js, "identity", { Range: "bytes=0-19" });
  expect(partial.status).toBe(206);
  expect(partial.headers["cache-control"]).toBe(identity.headers["cache-control"]);
  expect(partial.body).toEqual(identity.body.subarray(0, 20));
  for (const encoding of ["gzip", "br"] as const) {
    const encoded = await raw(js, encoding);
    expect(encoded.headers["content-encoding"]).toBe(encoding);
    expect(encoded.headers.vary?.toLowerCase()).toContain("accept-encoding");
    expect((encoding === "br" ? brotliDecompressSync : gunzipSync)(encoded.body)).toEqual(identity.body);
    expect(encoded.body.length).toBeLessThan(identity.body.length / 2);
  }
  const smallChunk = (await readdir("dist/client/assets")).find(name => /^shield-check-.*\.js$/.test(name))!;
  const fallback = await raw(`/assets/${smallChunk}`, "br");
  expect(fallback.status).toBe(200);
  expect(fallback.headers["content-encoding"]).toBeUndefined();
  expect(fallback.headers.vary?.toLowerCase()).toContain("accept-encoding");
  expect(fallback.body).toEqual((await raw(`/assets/${smallChunk}`, "identity")).body);
  const wallpaper = await page.request.get("/backgrounds/tidal-v1.jpg");
  expect(wallpaper.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  const logo = await page.request.get("/logos/chatgpt.png");
  expect(logo.headers()["cache-control"]).toBe("public, max-age=86400, must-revalidate");
  expect(logo.headers().etag).toBeTruthy();
  const conditionalLogo = await raw("/logos/chatgpt.png", "identity", { "If-None-Match": logo.headers().etag });
  expect(conditionalLogo.status).toBe(304);
  expect(conditionalLogo.headers["cache-control"]).toBe(logo.headers()["cache-control"]);
  for (const pathname of ["/", "/assets/missing-abcdef.js", "/backgrounds/missing-v1.jpg", "/api/home/posters/AAAAAAAAAAAAAAAAAAAAAAAA"]) {
    expect((await page.request.get(pathname)).headers()["cache-control"]).toBe("no-store");
  }
});

test.describe("normal motion startup measurements", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });
  test("records cold session, private navigation and bookmark readiness", async ({ page, browser, baseURL }, testInfo) => {
    await login(page);
    const storageState = await page.context().storageState();
    const samples = [];
    for (let index = 0; index < 3; index += 1) {
      const context = await browser.newContext({ storageState, reducedMotion: "no-preference" });
      try {
        const sample = await context.newPage();
        await sample.addInitScript(() => {
          const observer = new MutationObserver(() => {
            if (!performance.getEntriesByName("private-nav").length && document.querySelector('nav[aria-label="Primary"]')) {
              performance.mark("private-nav");
            }
            if (document.querySelector('[aria-label="Bookmark folders"]')) {
              performance.mark("folders-ready");
              observer.disconnect();
            }
          });
          observer.observe(document, { childList: true, subtree: true });
        });
        await sample.goto(baseURL!);
        await expect(sample.getByRole("navigation", { name: "Primary" })).toBeVisible();
        await expect(sample.getByRole("navigation", { name: "Bookmark folders" })).toBeVisible();
        const timings = await sample.evaluate(() => {
          const entry = (name: string) => performance.getEntriesByName(name, "mark")[0].startTime;
          const checks = (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
            .filter(item => ["/api/auth/me", "/api/setup/status"].includes(new URL(item.name).pathname));
          return {
            checks: checks.map(item => new URL(item.name).pathname).sort(),
            searchMs: entry("home-search-ready"),
            checksStartedMs: Math.max(...checks.map(item => item.startTime)),
            checksFinishedMs: Math.max(...checks.map(item => item.responseEnd)),
            navigationMs: entry("private-nav"), foldersMs: entry("folders-ready")
          };
        });
        expect(timings.checks).toEqual(["/api/auth/me", "/api/setup/status"]);
        expect(timings.navigationMs).toBeGreaterThanOrEqual(timings.checksFinishedMs);
        expect(timings.foldersMs).toBeGreaterThanOrEqual(timings.navigationMs);
        samples.push(timings);
      } finally { await context.close(); }
    }
    const navigationMedianMs = samples.map(sample => sample.navigationMs).sort((a, b) => a - b)[1];
    const report = JSON.stringify({ browser: testInfo.project.name, navigationMedianMs, samples });
    await writeFile(testInfo.outputPath("private-startup.json"), report);
    await testInfo.attach("private-startup.json", { body: report, contentType: "application/json" });
  });

  test("records cold and warm medians and request counts", async ({ page, browser, baseURL }, testInfo) => {
    await login(page);
    const storageState = await page.context().storageState();
    const samples: Array<{ kind: string; milliseconds: number; requests: number; searchReadyMs: number }> = [];
    for (let index = 0; index < 3; index += 1) {
      const context = await browser.newContext({ storageState, reducedMotion: "no-preference" });
      try {
        const sample = await context.newPage();
        let requests = 0;
        sample.on("request", request => {
          // Start accounting at navigation, so the previous page's late reads are excluded.
          if (request.isNavigationRequest() && request.frame() === sample.mainFrame()) requests = 0;
          requests += 1;
        });
        for (const kind of ["cold", "warm"]) {
          const start = performance.now();
          if (kind === "cold") await sample.goto(baseURL!); else await sample.reload();
          await sample.getByRole("searchbox", { name: "Search Google" }).waitFor();
          const elapsed = { kind, milliseconds: performance.now() - start, requests };
          const searchReadyMs = await sample.evaluate(() => performance.getEntriesByName("home-search-ready", "mark")[0]?.startTime);
          expect(searchReadyMs).toBeGreaterThan(0);
          samples.push({ ...elapsed, searchReadyMs });
        }
      } finally { await context.close(); }
    }
    const median = (kind: string, key: "milliseconds" | "searchReadyMs" = "milliseconds") =>
      samples.filter(sample => sample.kind === kind).map(sample => sample[key]).sort((a, b) => a - b)[1];
    const report = JSON.stringify({
      browser: testInfo.project.name, coldMedianMs: median("cold"), warmMedianMs: median("warm"),
      coldSearchReadyMs: median("cold", "searchReadyMs"), warmSearchReadyMs: median("warm", "searchReadyMs"), samples
    });
    await writeFile(testInfo.outputPath("startup-performance.json"), report);
    await testInfo.attach("startup-performance.json", { body: report, contentType: "application/json" });
  });
});
