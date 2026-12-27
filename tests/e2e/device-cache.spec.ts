import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { defaultHomepage, type HomepageSnapshot } from "../../src/shared/homepage";

const marker = "homelab-dashboard-cache-v1";
const origin = "https://device.test";
const passphrase = "a disposable local phrase";

// A fast cache hit can finish the assertion while an independent summary is
// still being proxied. Drain those handlers before Playwright disposes the API context.
test.afterEach(async ({ context }) => {
  await Promise.all(context.pages().map(tab => tab.unrouteAll({ behavior: "wait" })));
});

async function sections(page: Page, inspectCleared = false) {
  return page.evaluate(async ({ name, inspectCleared }) => {
    if (!inspectCleared && !localStorage.getItem(name)) return [];
    return new Promise<string[]>((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => {
        const database = request.result;
        const read = database.transaction("cache").objectStore("cache").getAllKeys();
        read.onsuccess = () => resolve(read.result.map(String));
        read.onerror = reject;
        database.close();
      };
      request.onerror = reject;
    });
  }, { name: marker, inspectCleared });
}

// Model the HTTPS reverse proxy in the browser. The backend tests independently
// cover the session key, secure transport, expiration and directory protocol.
async function fixture(page: Page, baseURL: string, expiresAt = Date.now() + 3600_000) {
  const snapshot: HomepageSnapshot = { revision: 12, data: defaultHomepage(), bookmarks: [], assets: [] };
  snapshot.data.collections.push({ id: "folder", workspaceId: "home", name: "Sample folder", parentId: null, sortOrder: 0 });
  snapshot.data.workspaces.work.savedNotes.push({ id: "note", title: "Sample note", text: "Saved offline text" });
  snapshot.data.workspaces.work.timesheetWeeks.push({ weekStart: "2026-02-02", days: ["Sample Monday", "", "", "", ""] });
  snapshot.bookmarks.push({
    id: "link", name: "Test bookmark", url: "https://example.test/saved", favorite: true, deletedAt: null,
    workspaceId: "home", collectionId: "folder", notes: "", readingState: "none", sortOrder: 0, updatedAt: "2026-01-01T00:00:00Z"
  });
  const state = {
    snapshot, offline: false, signedIn: true, key: 9, expiresAt,
    reads: [] as string[], summaries: [] as string[], writes: [] as string[], hold: Promise.resolve()
  };
  await page.request.post(new URL("/api/auth/login", baseURL).href, { data: { password: "e2e-admin-password" } });
  await page.route(origin + "/**", async route => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname.startsWith("/api/")) {
      if (route.request().method() !== "GET") state.writes.push(pathname);
      if (state.offline) return route.abort();
      state.reads.push(pathname);
    }
    if (pathname === "/api/auth/me") return route.fulfill({ json: state.signedIn ? {
      authenticated: true, username: "admin", authSource: "env",
      ...(searchParams.has("deviceCache") ? { deviceCache: {
        key: Buffer.alloc(32, state.key).toString("base64"), revision: snapshot.revision, expiresAt: state.expiresAt
      } } : {})
    } : { authenticated: false } });
    if (pathname === "/api/homepage") return route.fulfill({ json: snapshot });
    if (pathname === "/api/config/revision") return route.fulfill({ json: { revision: snapshot.revision } });
    if (pathname === "/api/settings") {
      const settings = await (await page.request.get(new URL(pathname, baseURL).href)).json();
      return route.fulfill({ json: { ...settings, revision: snapshot.revision } });
    }
    if (pathname === "/api/dashboard/summary") {
      const prefer = route.request().headers().prefer;
      state.summaries.push(prefer);
      await state.hold;
      const result = await page.request.get(new URL(pathname, baseURL).href, { headers: { prefer } });
      const summary = await result.json();
      if (summary.directoryVersion) summary.directoryRevision = snapshot.revision;
      return route.fulfill({ json: summary });
    }
    if (pathname.endsWith("/icon")) return route.fulfill({ status: 404 });
    return route.fulfill({ response: await page.request.get(new URL(pathname, baseURL).href) });
  });
  await page.goto(origin);
  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dashboard on this device" })).toBeVisible();
  return state;
}
async function enable(page: Page, offline = false) {
  if (offline) {
    await page.getByLabel("Allow read-only offline access").check();
    await page.getByLabel("Include saved notes and timesheets offline").check();
    await page.getByLabel("Offline passphrase", { exact: true }).fill(passphrase);
    await page.getByLabel("Confirm offline passphrase").fill(passphrase);
  }
  await page.getByRole("button", { name: "Save dashboard on this device" }).click();
  await expect(page.getByText(/Dashboard saved on this device/)).toBeVisible();
  await expect.poll(() => sections(page)).toEqual(expect.arrayContaining(["profile", "home", "settings", "services"]));
}

test("offline enrollment distinguishes saved data from an unavailable startup worker", async ({ page, baseURL }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "serviceWorker", { value: undefined }));
  await fixture(page, baseURL!);
  await enable(page, true);
  await expect(page.getByText(/Offline startup unavailable/)).toBeVisible();
  await expect(page.getByText(/Read-only offline access includes links/)).toHaveCount(0);
  await expect(page.getByText(/Offline startup ready/)).toHaveCount(0);
});

test("missing settings leave a partial copy until a successful retry", async ({ page, baseURL }) => {
  await fixture(page, baseURL!);
  await page.route(origin + "/api/settings", route => route.fulfill({ status: 503, json: { error: "Settings interrupted" } }),
    { times: 1 });
  await page.reload();
  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByText(/Settings interrupted/)).toBeVisible();
  // Keep settings unavailable through the automatic retry on enrollment.
  await page.route(origin + "/api/settings", route => route.fulfill({ status: 503, json: { error: "Settings interrupted" } }),
    { times: 1 });
  await page.getByRole("button", { name: "Save dashboard on this device" }).click();
  await expect.poll(() => sections(page)).toEqual(expect.arrayContaining(["profile", "home", "services"]));
  expect(await sections(page)).not.toContain("settings");
  await expect(page.getByText(/Device copy incomplete/)).toBeVisible();
  await expect(page.getByText(/Dashboard saved on this device/)).toHaveCount(0);
  await page.getByRole("button", { name: "Retry saving device copy" }).click();
  await expect(page.getByText(/Dashboard saved on this device/)).toBeVisible();
  expect(await sections(page)).toContain("settings");
});

test("malformed startup responses keep editors closed without deleting the offline copy", async ({ page, baseURL }) => {
  await fixture(page, baseURL!);
  await enable(page, true);
  const before = await sections(page);
  for (const routePattern of ["/api/auth/me**", "/api/setup/status"]) {
    await page.route(origin + routePattern, route => route.fulfill({
      status: 200, contentType: "text/html", body: "<h1>Temporarily unavailable</h1>"
    }), { times: 1 });
    await page.reload();
    await expect(page.getByLabel("Offline passphrase", { exact: true })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);
    expect(await sections(page)).toEqual(before);
  }
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
});

for (const section of ["profile", "utilities"]) {
  test(`a transient ${section} read failure preserves the encrypted offline copy`, async ({ page, baseURL }) => {
    const state = await fixture(page, baseURL!);
    await enable(page, true);
    const before = await sections(page);
    await page.addInitScript(key => {
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (name) {
        if (name === key && !sessionStorage.getItem("read-interrupted")) {
          sessionStorage.setItem("read-interrupted", key);
          throw new DOMException("Temporary read failure", "UnknownError");
        }
        return get.call(this, name);
      };
    }, section);
    state.reads.length = 0;
    await page.reload();
    await expect(page.getByRole("button", { name: "Sample folder" })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem("read-interrupted"))).toBe(section);
    expect(await sections(page)).toEqual(before);
    if (section === "utilities") expect(state.reads).not.toContain("/api/homepage");
    else await expect(page.getByText(/Could not read the device copy/)).toBeVisible();
    state.offline = true;
    await page.reload();
    const input = page.getByLabel("Offline passphrase", { exact: true });
    await input.fill(passphrase);
    await input.press("Enter");
    await expect(page.getByRole("region", { name: "Offline dashboard" })).toContainText("Test bookmark");
  });
}

test("device cache reuses unchanged configuration, checks live signals and invalidates stale or foreign copies", async ({ page, baseURL }) => {
  const state = await fixture(page, baseURL!);
  expect(await sections(page)).toEqual([]);
  await enable(page);
  const local = await page.evaluate(async name => {
    const db = await new Promise<IDBDatabase>(resolve => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
    });
    const rows = await new Promise<unknown[]>(resolve => {
      const request = db.transaction("cache").objectStore("cache").getAll();
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    return JSON.stringify([localStorage, rows]);
  }, marker);
  for (const text of ["Test bookmark", "Sample note", "example.test/saved", Buffer.alloc(32, 9).toString("base64")])
    expect(local).not.toContain(text);
  state.reads.length = 0;
  let release!: () => void;
  state.hold = new Promise(resolve => { release = resolve; });
  try {
    await page.reload();
    await expect(page.getByRole("button", { name: "Sample folder" })).toBeVisible();
    await expect(page.getByText("Saved services · Checking health…")).toBeVisible();
    expect(state.summaries.at(-1)).toMatch(/service-directory=[a-f0-9]{64}$/);
    expect(state.reads).not.toContain("/api/homepage");
    expect(state.reads).not.toContain("/api/settings");
  } finally { release(); }
  await expect(page.getByText("Saved services · Checking health…")).toHaveCount(0);
  state.snapshot.revision++;
  state.snapshot.data.collections[0].name = "Updated folder";
  await page.reload();
  await expect(page.getByRole("button", { name: "Updated folder" })).toBeVisible();
  expect(state.reads.filter(path => path === "/api/homepage")).toHaveLength(1);
  expect(state.reads.filter(path => path === "/api/settings")).toHaveLength(1);
  state.offline = true;
  await page.reload();
  await expect(page.getByText("Dashboard unavailable")).toBeVisible();
  await expect(page.getByLabel("Offline passphrase")).toHaveCount(0);
  state.offline = false;
  state.key++;
  await page.reload();
  await expect(page.getByText(/Device copy unavailable/)).toBeVisible();
  await expect.poll(() => sections(page)).toEqual([]);
});

test("offline unlock is read-only, locks again, recovers automatically and clears on session rejection", async ({ page, baseURL }) => {
  const state = await fixture(page, baseURL!);
  await enable(page, true);
  state.offline = true;
  await page.setViewportSize({ width: 320, height: 640 });
  await page.reload();
  const field = page.getByLabel("Offline passphrase", { exact: true });
  await field.fill("incorrect phrase");
  await field.press("Enter");
  await expect(page.getByText(/Could not unlock/)).toBeVisible();
  await expect(page.getByText("Test bookmark")).toHaveCount(0);
  await field.fill(passphrase);
  await field.press("Enter");
  const offline = page.getByRole("region", { name: "Offline dashboard" });
  await expect(offline.getByRole("link", { name: /Test bookmark/ })).toHaveAttribute("href", "https://example.test/saved");
  await expect(offline.locator(".saved-links").nth(1).getByRole("link").first()).toBeVisible();
  await expect(offline.getByRole("heading", { name: /Offline · Read only/ })).toBeFocused();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter(v => ["serious", "critical"].includes(v.impact ?? ""))).toEqual([]);
  await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);
  await offline.getByRole("button", { name: "Work" }).click();
  await offline.getByText("Sample note").click();
  await expect(offline.getByText("Saved offline text")).toBeVisible();
  await offline.getByText("Week of 2026-02-02").click();
  await expect(offline.getByText("Sample Monday")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await offline.getByRole("button", { name: "Lock", exact: true }).click();
  await expect(offline).toHaveCount(0);
  await field.fill(passphrase);
  await field.press("Enter");
  await expect(offline).toBeVisible();
  expect(state.writes).toEqual([]);
  state.offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
  await expect(offline).toHaveCount(0);
  state.signedIn = false;
  await page.reload();
  await expect(page.getByRole("button", { name: "Unlock" })).toBeVisible();
  await expect.poll(() => sections(page, true)).toEqual([]);
  state.offline = true;
  await page.reload();
  await expect(page.getByText("Dashboard unavailable")).toBeVisible();
  await expect(field).toHaveCount(0);
});

test("the active uploaded background is encrypted, reused and removed with the dashboard", async ({ page, baseURL }) => {
  const state = await fixture(page, baseURL!);
  const asset = "a".repeat(64);
  // A change after opening Settings must be included before confirming enrollment.
  state.reads.length = 0;
  state.snapshot.data.workspaces.home.layout.background = "asset:" + asset;
  state.snapshot.assets.push({ id: asset, mimeType: "image/png" });
  state.snapshot.revision++;
  let reads = 0;
  await page.route(origin + "/api/homepage/assets/" + asset, route => {
    reads++;
    return route.fulfill({ contentType: "image/png", body: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64") });
  });
  await enable(page);
  expect(state.reads).toContain("/api/homepage");
  expect(state.reads).toContain("/api/settings");
  await page.reload();
  await expect.poll(() => sections(page)).toContain("background-home");
  const count = reads;
  await page.reload();
  await expect(page.locator(".browser-home")).toHaveCSS("background-image", /data:image\/png/);
  expect(reads).toBe(count);
  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Remove dashboard from this device" }).click();
  await expect.poll(() => sections(page, true)).toEqual([]);
});

test("a locked offline copy expires even without a network connection", async ({ page, baseURL }) => {
  const state = await fixture(page, baseURL!);
  await enable(page, true);
  state.offline = true;
  await page.clock.setFixedTime(state.expiresAt + 1000);
  await page.reload();
  await expect(page.getByText("Dashboard unavailable")).toBeVisible();
  await expect.poll(() => sections(page, true)).toEqual([]);
  await expect(page.getByLabel("Offline passphrase")).toHaveCount(0);
});

test("storage failure leaves the ordinary server-backed dashboard usable", async ({ page, baseURL }) => {
  await page.addInitScript(() => Object.defineProperty(window, "indexedDB", {
    get() { throw new Error("Storage blocked"); }
  }));
  const state = await fixture(page, baseURL!);
  await expect(page.getByText(/Open over HTTPS with browser storage enabled/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Sample folder" })).toBeVisible();
  expect(state.reads.filter(path => path === "/api/homepage")).toHaveLength(2);
});

test("a cached forecast survives a new page and refreshes after fifteen minutes", async ({ page, baseURL }) => {
  const state = await fixture(page, baseURL!);
  await enable(page);
  state.snapshot.data.workspaces.home.layout.widgets.find(item => item.id === "weather")!.enabled = true;
  state.snapshot.revision++;
  const settings = await (await page.request.get("/api/settings")).json();
  const location = { name: "Example City" };
  settings.dashboardUtilities.weather = { enabled: true, units: "metric", location };
  await page.route(origin + "/api/settings", route => route.fulfill({ json: { ...settings, revision: state.snapshot.revision } }));
  let requests = 0;
  await page.route(origin + "/api/utilities/summary", route => route.fulfill({ json: {
    weather: { state: "ready", data: { location, units: "metric", temperature: 20 + ++requests, weatherCode: 0, condition: "Clear" }, stale: false },
    releases: { state: "disabled", data: null, stale: false }
  } }));
  await page.reload();
  const weather = page.getByRole("button", { name: /^Weather:/ });
  await expect(weather).toContainText("21°C");
  await expect.poll(() => sections(page)).toContain("utilities");
  await page.reload();
  await expect(weather).toContainText("21°C");
  expect(requests).toBe(1);
  await page.clock.setFixedTime(Date.now() + 16 * 60_000);
  await page.reload();
  await expect(weather).toContainText("22°C");
  expect(requests).toBe(2);
});

test("another tab removing the device copy locks the offline view", async ({ page, baseURL, context }) => {
  const state = await fixture(page, baseURL!);
  await enable(page, true);
  const other = await context.newPage();
  await fixture(other, baseURL!, state.expiresAt);
  state.offline = true;
  await page.reload();
  const input = page.getByLabel("Offline passphrase", { exact: true });
  await input.fill(passphrase);
  await input.press("Enter");
  const offline = page.getByRole("region", { name: "Offline dashboard" });
  await expect(offline).toBeVisible();
  await other.getByRole("button", { name: "Remove dashboard from this device" }).click();
  await expect(offline).toHaveCount(0);
  await expect(input).toHaveCount(0);
  await expect.poll(() => sections(page, true)).toEqual([]);
});
