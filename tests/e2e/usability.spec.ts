import { expect, test, type Page } from "@playwright/test";
import type { HomepageSnapshot } from "../../src/shared/homepage";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name, exact: true });
const search = (page: Page) => page.getByRole("searchbox", { name: "Search Google" });
const details = (page: Page) => page.locator(".svc-card [aria-label^='Show details for']").first();
const focus = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));
const frame = (page: Page) => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
function gate() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}
async function signIn(page: Page) {
  expect((await page.request.post("/api/auth/login", { data: { password: "e2e-admin-password" } })).ok()).toBe(true);
}
async function ready(page: Page) {
  await signIn(page);
  await page.goto("/");
  await expect(details(page)).toBeVisible();
}

test("a delayed note completion preserves a newer settings draft and discard warning", async ({ page }) => {
  await ready(page);
  const saved = gate(), held = gate();
  await page.route("**/api/homepage/state", async route => {
    const response = await route.fetch();
    saved.release();
    await held.wait;
    await route.fulfill({ response });
  }, { times: 1 });
  try {
    await nav(page, "Notes").click();
    await page.getByLabel("Workspace notes").fill("Delayed response example");
    await button(page, "Save notes").click();
    await saved.wait;
    await nav(page, "Settings").click();
    await button(page, "Integrations & system").click();
    const field = page.getByLabel("Search engine");
    const next = await field.inputValue() === "brave" ? "google" : "brave";
    await field.selectOption(next);
    const response = page.waitForResponse(r => r.url().endsWith("/api/homepage/state"));
    held.release();
    expect((await response).ok()).toBe(true);
    await frame(page);
    await expect(field).toHaveValue(next);
    page.once("dialog", dialog => dialog.dismiss());
    await nav(page, "Services").click();
    await expect(field).toHaveValue(next);
  } finally { held.release(); }
});

test("a local service favorite leaves the next note save on the current revision", async ({ page }) => {
  await ready(page);
  await expect(page.getByRole("navigation", { name: "Bookmark folders" })).toBeVisible();
  await expect(page.getByText("Loading settings…", { exact: true })).toHaveCount(0);
  const reads: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path === "/api/homepage" || path === "/api/settings") reads.push(path);
  });
  const refreshed = page.waitForResponse(r => r.url().endsWith("/api/dashboard/summary"));
  await page.locator(".svc-card [aria-label$='favorites']").first().click();
  await refreshed;
  await nav(page, "Notes").click();
  await page.getByLabel("Workspace notes").fill("Saved after changing a favorite");
  const save = page.waitForResponse(r => r.url().endsWith("/api/homepage/state"));
  await button(page, "Save notes").click();
  expect((await save).status()).toBe(200);
  await expect(page.getByLabel("Workspace notes")).toHaveValue("");
  expect(reads).toEqual([]);
});

test("a service change reconciles a concurrent note instead of advancing a stale copy", async ({ page }) => {
  await ready(page);
  await expect(page.getByRole("navigation", { name: "Bookmark folders" })).toBeVisible();
  const { data, revision } = await (await page.request.get("/api/homepage")).json() as HomepageSnapshot;
  data.workspaces.home.savedNotes.push({ id: "concurrent-example", title: "Other device", text: "Keep this note" });
  expect((await page.request.post("/api/homepage/state", { data: { data, revision } })).ok()).toBe(true);
  const updated = page.waitForResponse(r => r.url().endsWith("/api/homepage"));
  await page.locator(".svc-card [aria-label$='favorites']").first().click();
  await updated;
  await nav(page, "Notes").click();
  await expect(page.getByRole("region", { name: "Saved notes" })).toContainText("Keep this note");
});

test("the sidebar and settings workspace controls both protect a customized layout", async ({ page }) => {
  await ready(page);
  await nav(page, "Settings").click();
  await button(page, "Customize home").click();
  const accent = page.getByLabel("Accent", { exact: true });
  const next = await accent.inputValue() === "blue" ? "green" : "blue";
  await accent.selectOption(next);
  const prompts: string[] = [];
  page.on("dialog", async dialog => {
    prompts.push(dialog.message());
    if (prompts.length === 3) await dialog.accept();
    else await dialog.dismiss();
  });
  await button(page, "Bookmarks").click();
  await page.getByRole("menuitem", { name: "Switch to Work bookmarks" }).click();
  await expect(accent).toHaveValue(next);
  await page.keyboard.press("Escape");
  const work = page.getByRole("group", { name: "Workspace settings" }).getByRole("button", { name: "Work" });
  await work.click();
  await expect(accent).toHaveValue(next);
  await work.click();
  await expect(button(page, "Customize work")).toBeVisible();
  expect(prompts).toEqual(Array(3).fill(expect.stringContaining("Homepage customization")));
});

test("saving a full note leaves a separate quick note unsaved and ready to save", async ({ page }) => {
  await ready(page);
  await nav(page, "Notes").click();
  const quick = page.getByLabel("Workspace notes");
  await quick.fill("Unsubmitted quick draft");
  await button(page, "New note").click();
  await page.getByLabel("Note text").fill("Separate full note");
  await button(page, "Save note").click();
  await expect(page.locator(".hp-note-compose")).toContainText("Unsaved draft");
  await expect(quick).toHaveValue("Unsubmitted quick draft");
  const library = page.getByRole("region", { name: "Saved notes" });
  await expect(library).toContainText("Separate full note");
  await expect(library).not.toContainText("Unsubmitted quick draft");
  await button(page, "Save notes").click();
  await expect(quick).toHaveValue("");
  await expect(library).toContainText("Unsubmitted quick draft");
  await expect(library).toContainText("Separate full note");
});

test("quick and full note editors keep typing through a delayed save and reuse the same ID", async ({ page, context }) => {
  await ready(page);
  await nav(page, "Notes").click();
  const text = page.getByLabel("Workspace notes");
  await text.fill("Draft before leaving");
  await nav(page, "Services").click();
  await nav(page, "Notes").click();
  await expect(text).toHaveValue("Draft before leaving");
  await button(page, "Work").click();
  await expect(text).toHaveValue("");
  await button(page, "Home").click();
  const other = await context.newPage();
  await other.goto("/");
  await button(other, "Work").click();
  await page.bringToFront();
  await expect(text).toHaveValue("Draft before leaving");
  await other.close();
  for (const full of [false, true]) {
    const saved = gate(), held = gate();
    await page.route("**/api/homepage/state", async route => {
      const response = await route.fetch();
      saved.release();
      await held.wait;
      await route.fulfill({ response });
    }, { times: 1 });
    const row = page.locator(".hp-note").filter({ hasText: "Review first line" });
    if (full) await row.click();
    const field = full ? page.getByLabel("Note text") : text;
    const submit = button(page, full ? "Save note" : "Save notes");
    const original = full ? "Review first line\nSecond line" : "Review first line";
    const next = original + (full ? "\nThird line" : "\nSecond line");
    try {
      await field.fill(original);
      await submit.click();
      await saved.wait;
      await field.fill(next);
    } finally { held.release(); }
    await expect(page.getByText("New changes unsaved", { exact: true })).toBeVisible();
    await expect(field).toHaveValue(next);
    expect(await page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })))).toBe(true);
    await submit.click();
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(full ? "Third line" : "Second line");
    await expect(text).toHaveValue("");
  }
  await page.reload();
  await nav(page, "Notes").click();
  await expect(button(page, "Work")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Home").click();
  await expect(page.locator(".hp-note").filter({ hasText: "Third line" })).toHaveCount(1);
});

test("one note error owns recovery and a lost reply cannot duplicate the write", async ({ page }) => {
  await ready(page);
  await nav(page, "Notes").click();
  const editor = page.getByLabel("Workspace notes");
  await editor.fill("Verify before repeating");
  let writes = 0;
  await page.route("**/api/homepage/state", async route => {
    writes++;
    await route.fetch();
    await route.fulfill({ status: 503, json: { error: "Note reply interrupted" } });
  });
  await button(page, "Save notes").click();
  await expect(page.getByText(/Note reply interrupted/)).toHaveCount(1);
  await expect(page.locator(".app-error")).toHaveCount(0);
  await expect(editor).toHaveValue("Verify before repeating");
  await button(page, "Save notes").click();
  await expect(button(page, "Keep draft against latest version")).toBeVisible();
  expect(writes).toBe(1);
  await expect(page.locator(".hp-note").filter({ hasText: "Verify before repeating" })).toHaveCount(1);
});

for (const slow of ["homepage", "dashboard/summary"]) {
  test("palette keeps the selected command when late results arrive from " + slow, async ({ page }) => {
    await signIn(page);
    const held = gate();
    await page.route("**/api/" + slow, async route => {
      const json = await (await route.fetch()).json();
      if (slow === "homepage") json.bookmarks = [{ id: "late", name: "Go to Services guide", url: "https://example.test/" }];
      else json.groups[0].resources[0].name = "Go to Services guide";
      await held.wait;
      await route.fulfill({ json });
    });
    try {
      await page.goto("/");
      await nav(page, "Services").waitFor();
      await page.keyboard.press("Control+k");
      const input = page.getByRole("combobox", { name: "Search services and actions" });
      await input.fill("Go to");
      await input.press("ArrowDown");
      const selected = page.getByRole("option", { selected: true });
      await expect(selected).toHaveText("Go to Services");
      held.release();
      await expect(page.getByRole("option", { name: /Go to Services guide/ })).toBeVisible();
      await expect(selected).toHaveText("Go to Services");
      await expect(input).toHaveAttribute("aria-activedescendant", (await selected.getAttribute("id"))!);
      await input.press("Enter");
      await expect(page.locator(".service-launcher")).toBeVisible();
    } finally { held.release(); }
  });
}

test("a settings draft can veto navigation and the host command lands on Name", async ({ page }) => {
  await ready(page);
  const calls: string[] = [];
  page.on("request", request => calls.push(new URL(request.url()).pathname));
  await nav(page, "Settings").click();
  await button(page, "Integrations & system").click();
  const field = page.getByLabel("Search engine");
  await field.waitFor();
  await frame(page);
  expect(calls.filter(path => ["/api/metrics/hosts", "/api/api-widget-templates", "/api/api-widget-suggestions"].includes(path))).toEqual([]);
  const engine = await field.inputValue() === "brave" ? "google" : "brave";
  await field.selectOption(engine);
  page.once("dialog", dialog => dialog.dismiss());
  await button(page, "Appearance & widgets").click();
  await expect(field).toHaveValue(engine);
  page.once("dialog", dialog => dialog.accept());
  await nav(page, "Services").click();
  await expect(page.locator(".service-launcher")).toBeVisible();
  await page.keyboard.press("Control+k");
  const input = page.getByPlaceholder("Search services and actions…");
  await input.fill("Add a host monitor");
  await input.press("Enter");
  await expect(page.locator(".host-monitor-form").getByLabel("Name", { exact: true })).toBeFocused();
});

test("palette opens details for a service with no web address", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/dashboard/summary", async route => {
    const json = await (await route.fetch()).json();
    Object.assign(json.groups[0].resources[0], { name: "Host without link", url: null });
    await route.fulfill({ json });
  });
  await page.goto("/");
  await details(page).waitFor();
  await nav(page, "Notes").click();
  await page.keyboard.press("Control+k");
  const input = page.getByPlaceholder("Search services and actions…");
  await input.fill("Host without link");
  await input.press("Enter");
  await expect(page.getByRole("dialog", { name: "Host without link details" })).toBeVisible();
});

test("post-save service data wins over an older in-flight summary", async ({ page }) => {
  await ready(page);
  await button(page, "Manage services").click();
  await button(page, "Group").click();
  await page.locator('form.service-form-panel [name="name"]').fill("Visible after saving");
  const started = gate(), held = gate();
  await page.route("**/api/dashboard/summary", async route => {
    const response = await route.fetch();
    started.release();
    await held.wait;
    await route.fulfill({ response });
  }, { times: 1 });
  try {
    await focus(page);
    await started.wait;
    await button(page, "Add group").click();
    await button(page, "Service").click();
    await expect(page.locator("select[name=groupId] option").filter({ hasText: "Visible after saving" })).toHaveCount(1);
  } finally { held.release(); }
});

test("denied local storage leaves online controls and alternate search usable", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Blocked", "SecurityError"); } });
    window.open = url => { document.title = String(url); return null; };
  });
  await page.route("**/api/settings", async route => {
    const json = await (await route.fetch()).json();
    json.dashboardUtilities.searchEngine = "brave";
    await route.fulfill({ json });
  });
  await ready(page);
  await expect(page.getByText(/Browser storage is unavailable/)).toBeVisible();
  await search(page).fill("explicit web query");
  await button(page, "Search with Brave").click();
  await expect(page).toHaveTitle("https://search.brave.com/search?q=explicit%20web%20query");
  await button(page, "Work").click();
  await expect(button(page, "Work")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Operations").click();
  await expect(page.getByRole("heading", { name: "Lab Command Center" })).toBeVisible();
});

test("a stalled revision cannot stop health polling and focus bursts are coalesced", async ({ page }) => {
  await page.clock.install();
  await ready(page);
  let summaries = 0, builds = 0, revisions = 0;
  const held = gate();
  await page.route("**/api/config/revision", async route => { revisions++; await held.wait; await route.continue(); });
  page.on("request", request => {
    if (request.url().endsWith("/api/dashboard/summary")) summaries++;
    if (request.url().endsWith("/api/build")) builds++;
  });
  try {
    for (let i = 0; i < 4; i++) {
      await focus(page);
      await page.clock.fastForward(300);
    }
    await expect.poll(() => revisions).toBe(1);
    expect(summaries).toBe(1);
    expect(builds).toBe(1);
    for (let i = 0; i < 2; i++) {
      const read = page.waitForResponse(response => response.url().endsWith("/api/dashboard/summary"));
      await page.clock.fastForward(30_000);
      await read;
      await page.clock.runFor(60);
      await expect(page.locator(".loading-strip")).toHaveCount(0);
    }
    expect(summaries).toBeGreaterThanOrEqual(3);
  } finally { held.release(); }
});

test("the same service keeps its history through refresh, error and retry", async ({ page }) => {
  await ready(page);
  await button(page, "Show details for OPNsense Gateway").click();
  const drawer = page.getByRole("dialog");
  const history = drawer.locator(".heartbeat-lg .hb-tick:not(.hb-empty)");
  await expect(history).toHaveCount(48);
  const held = gate();
  await page.route("**/api/resources/*", async route => {
    await held.wait;
    await route.fulfill({ status: 503, json: { error: "Detail interrupted" } });
  }, { times: 1 });
  try {
    await focus(page);
    await expect(drawer.getByText(/Refreshing checks/)).toBeVisible();
    await expect(history).toHaveCount(48);
  } finally { held.release(); }
  await expect(drawer.getByRole("alert")).toContainText("Detail interrupted");
  await expect(history).toHaveCount(48);
  await button(page, "Retry checks").click();
  await expect(drawer.getByRole("alert")).toHaveCount(0);
  await expect(history).toHaveCount(48);
});

test("unlock stays busy until the authenticated session check completes", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Password").fill("e2e-admin-password");
  const held = gate(), started = gate();
  await page.route("**/api/auth/me", async route => { started.release(); await held.wait; await route.continue(); });
  try {
    await button(page, "Unlock").click();
    await started.wait;
    await expect(button(page, "Unlocking…")).toBeDisabled();
  } finally { held.release(); }
  await expect(nav(page, "Notes")).toBeVisible();
});

test("a controlled warm start and real sign-out in another tab clear private drafts", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: "allow" });
  try {
    const page = await context.newPage();
    await ready(page);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker?.controller))).toBe(true);
    await page.reload();
    await nav(page, "Notes").click();
    await page.getByLabel("Workspace notes").fill("Session-only draft");
    const other = await context.newPage();
    await other.goto("/");
    await other.getByTitle("Log out").click();
    await expect(button(other, "Unlock")).toBeVisible();
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.getByText(/session expired or was invalidated/i)).toBeVisible();
    await page.getByLabel("Password").fill("e2e-admin-password");
    await button(page, "Unlock").click();
    await nav(page, "Notes").click();
    await expect(page.getByLabel("Workspace notes")).toHaveValue("");
  } finally { await context.close(); }
});

for (const width of [320, 390, 1366]) {
  test("search stays in view with zero, twelve and fifty folders at " + width, async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
    for (const count of [0, 12, 50]) {
      const auth = gate(), home = gate();
      await page.route("**/api/auth/me", async route => { await auth.wait; await route.continue(); }, { times: 1 });
      await page.route("**/api/homepage", async route => {
        const json: HomepageSnapshot = await (await route.fetch()).json();
        json.data.workspaces.home.layout.centerShortcuts = null;
        json.data.collections = Array.from({ length: count }, (_, i) => ({
          id: "folder-" + i, name: "Folder " + i, workspaceId: "home", parentId: null, sortOrder: i,
        }));
        await home.wait;
        await route.fulfill({ json });
      }, { times: 1 });
      try {
        await page.goto("/");
        const field = search(page);
        await field.fill("Stable query");
        const top = (await field.boundingBox())!.y;
        auth.release();
        await expect(button(page, "Open services")).toBeVisible();
        await frame(page);
        expect(Math.abs((await field.boundingBox())!.y - top)).toBeLessThan(16);
        home.release();
        await details(page).waitFor();
        await frame(page);
        const box = (await field.boundingBox())!;
        expect(Math.abs(box.y - top)).toBeLessThan(16);
        expect(box.y + box.height).toBeLessThan(320);
        await expect(field).toBeFocused();
        await expect(field).toHaveValue("Stable query");
        await expect(button(page, "Open services")).toHaveCount(0);
        if (width < 600) {
          await expect(page.locator(".svc-actions").first()).toHaveCSS("opacity", "1");
          expect((await details(page).boundingBox())!.width).toBeGreaterThanOrEqual(44);
          expect((await page.locator(".svc-card .svc-name").first().boundingBox())!.width).toBeGreaterThanOrEqual(90);
        }
        if (count) {
          const more = button(page, "More folders");
          await more.press("ArrowDown");
          await expect(page.getByRole("menuitem", { name: "Folder " + (count - 1), exact: true })).toHaveCount(1);
          await page.keyboard.press("Escape");
          await expect(more).toBeFocused();
        }
        expect(await page.locator(".workspace-scroll").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      } finally { auth.release(); home.release(); }
    }
  });
}

test("slow settings and failed layout offer accurate states and a usable service launcher", async ({ page }) => {
  await signIn(page);
  const held = gate();
  let failed = true;
  await page.route("**/api/settings", async route => { await held.wait; await route.continue(); });
  await page.route("**/api/homepage", async route => {
    if (failed) return route.fulfill({ status: 503, json: { error: "Layout interrupted" } });
    const json: HomepageSnapshot = await (await route.fetch()).json();
    for (const widget of json.data.workspaces.home.layout.widgets) {
      if (widget.id === "weather") widget.enabled = true;
      if (widget.id === "services") widget.enabled = false;
    }
    await route.fulfill({ json });
  });
  try {
    await page.goto("/");
    await expect(page.getByText(/Layout interrupted/)).toBeVisible();
    await button(page, "Open services").click();
    await expect(page.locator(".launcher-service").first()).toBeVisible();
    await nav(page, "Dashboard").click();
    failed = false;
    await button(page, "Reload saved data").click();
    await expect(page.getByText("Loading weather settings…")).toBeVisible();
    await expect(button(page, "Open services")).toHaveCount(0);
    await expect(details(page)).toHaveCount(0);
  } finally { held.release(); }
});

test("emptying a final bookmark page focuses the nearest remaining row", async ({ page }) => {
  await signIn(page);
  const links = Array.from({ length: 61 }, (_, index) => ({
    id: "link-" + index, name: "Example " + index, url: "https://example.test/" + index, workspaceId: "home",
    notes: "", favorite: false, deletedAt: null, readingState: "none", collectionId: null, sortOrder: index,
  }));
  await page.route("**/api/homepage", async route => {
    const data = await (await route.fetch()).json();
    await route.fulfill({ json: { ...data, bookmarks: links } });
  });
  await page.route("**/api/homepage/bookmarks/bulk", async route => {
    const { revision, ids, action } = route.request().postDataJSON();
    expect(route.request().headers().prefer).toBe("return=minimal");
    expect(ids).toEqual(["link-60"]);
    expect(action).toBe("trash");
    await route.fulfill({ json: {
      revision: revision + 2, previousRevision: revision, removedBookmarkIds: [],
      changedBookmarks: [{ ...links[60], deletedAt: new Date().toISOString() }],
    } });
  });
  await page.goto("/");
  await nav(page, "Settings").click();
  await button(page, "Bookmarks & folders").click();
  await button(page, "Next").click();
  await page.getByLabel("Select Example 60", { exact: true }).check();
  await button(page, "Move to trash").click();
  await expect(page.locator(".hp-link-row")).toHaveCount(60);
  await expect(page.getByLabel("Select Example 59", { exact: true })).toBeFocused();
});

test("scroll is restored per view on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await ready(page);
  const position = () => page.locator(".workspace-scroll").evaluate(el => el.scrollTop);
  await page.locator(".workspace-scroll").evaluate(el => { el.scrollTop = 200; });
  await frame(page);
  expect(await position()).toBe(200);
  await nav(page, "Notes").click();
  await expect(page.getByRole("heading", { name: "Your notes" })).toBeVisible();
  expect(await position()).toBe(0);
  await nav(page, "Dashboard").click();
  await expect.poll(position).toBe(200);
});

test("a vanished palette selection requires an explicit replacement", async ({ page }) => {
  await signIn(page);
  let visible = true;
  await page.route("**/api/dashboard/summary", async route => {
    const json = await (await route.fetch()).json();
    if (visible) json.groups[0].resources[0].name = "Go to Services fixture";
    await route.fulfill({ json });
  });
  await page.goto("/");
  await details(page).waitFor();
  await page.keyboard.press("Control+k");
  const input = page.getByPlaceholder("Search services and actions…");
  await input.fill("Go to Services");
  await expect(page.getByRole("option", { selected: true })).toContainText("fixture");
  visible = false;
  await focus(page);
  await expect(page.getByText(/selected result is unavailable/)).toBeVisible();
  await input.press("Enter");
  await expect(input).toBeFocused();
  await input.press("ArrowDown");
  await input.press("Enter");
  await expect(page.locator(".service-launcher")).toBeVisible();
});

test("Operations starts code and data together and offers Retry only on failure", async ({ page }) => {
  await ready(page);
  const held = gate();
  const chunk = page.waitForRequest(/\/DashboardConsole-[^/]+\.js$/);
  await page.route("**/api/dashboard", async route => {
    expect(route.request().headers().prefer).toBe("favorite-bookmarks");
    await held.wait;
    await route.fulfill({ status: 503, json: { error: "Operations interrupted" } });
  }, { times: 1 });
  try {
    await button(page, "Operations").click();
    await chunk;
    await expect(page.getByText("Loading operations…")).toBeVisible();
    await expect(button(page, "Retry")).toHaveCount(0);
  } finally { held.release(); }
  await expect(page.getByText(/Operations interrupted/)).toHaveCount(1);
  await button(page, "Retry").click();
  await expect(page.getByRole("heading", { name: "Lab Command Center" })).toBeVisible();
});
