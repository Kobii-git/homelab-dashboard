import { mergeBookmarks } from "../src/client/features/homepage/useHomepage";
import { builtInBackgrounds } from "../src/shared/backgrounds";
import { deflateSync } from "node:zlib";
import { PrismaClient } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { createApp } from "../src/server/app";
import { getEnv } from "../src/server/env";
import { defaultHomepage, type HomepageSnapshot } from "../src/shared/homepage";
import { initializeHomepage, parseBookmarkHtml } from "../src/server/homepage";
import {
  decodeBackup,
  encodeBackup,
  exportConfiguration,
  restoreConfiguration,
  validateBackground,
} from "../src/server/homepageBackup";

const prisma = new PrismaClient();
let app: FastifyInstance;
let cookies: Record<string, string> = {};
let sessionOnly: Record<string, string>;
async function snapshot(): Promise<HomepageSnapshot> {
  const r = await app.inject({ url: "/api/homepage", cookies });
  expect(r.statusCode).toBe(200);
  return r.json();
}
async function send(url: string, payload: unknown, customCookies = cookies) {
  return app.inject({
    method: "POST",
    url,
    payload: payload as object,
    cookies: customCookies,
  });
}
beforeAll(async () => {
  await prisma.resource.deleteMany();
  await prisma.dashboardGroup.deleteMany();
  await prisma.hostMonitor.deleteMany();
  await prisma.apiWidget.deleteMany();
  await prisma.systemConfig.deleteMany();
  await prisma.homepageAsset.deleteMany();
  await prisma.homepageState.deleteMany();
  const env = getEnv();
  app = await createApp({
    prisma,
    env: {
      ...env,
      cookieSecret: "test-cookie-secret-with-more-than-32-chars",
      ai: { ...env.ai, enabled: false, configured: false },
      opnsense: { ...env.opnsense, enabled: false, configured: false },
      truenas: { ...env.truenas, enabled: false, configured: false },
    },
    monitor: false,
  });
  const login = await send(
    "/api/auth/login",
    { username: "admin", password: "test-pass" },
    {},
  );
  expect(login.statusCode).toBe(200);
  for (const c of login.cookies) cookies[c.name] = c.value;
  sessionOnly = { ...cookies };
  const reauth = await send("/api/auth/reauth", { password: "test-pass" });
  expect(reauth.statusCode).toBe(204);
  for (const c of reauth.cookies) cookies[c.name] = c.value;
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe("private homepage", () => {
  it("returns revision-bound bookmark patches and preserves filtered positions", async () => {
    const url = "/api/homepage/bookmarks";
    const headers = { prefer: "return=minimal" };
    const ids: string[] = [];
    const write = (path: string, payload: object) => app.inject({ method: "POST", url: path, cookies, headers, payload });
    const bulk = async (action: string, selected: string[], extra = {}) => write(url + "/bulk", {
      revision: (await snapshot()).revision, action, ids: selected, ...extra,
    });
    const revision = (await snapshot()).revision;
    const bookmark = { name: "Alpha", workspaceId: "home", url: "https://example.test/a" };
    const payload = { revision, bookmark };
    expect((await app.inject({ method: "POST", url, payload, headers })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url, payload, headers, cookies: sessionOnly })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url, payload, cookies, headers: { ...headers, origin: "https://other.test" } })).statusCode).toBe(403);
    expect((await write(url, { revision, bookmark: { ...bookmark, url: "" } })).statusCode).toBe(400);
    try {
      for (const name of ["Alpha", "Bravo", "Charlie", "Zulu"]) {
        const result = await write(url, { revision: (await snapshot()).revision, bookmark: {
          ...bookmark, name, workspaceId: name === "Zulu" ? "work" : "home", url: "https://example.test/" + name,
        } });
        expect(result.statusCode).toBe(200);
        const patch = result.json();
        ids.push(patch.changedBookmarks[0].id);
        expect(result.headers["preference-applied"]).toBe("return=minimal");
        expect(patch.revision).toBe((await snapshot()).revision);
        expect(patch.changedBookmarks).toHaveLength(1);
        expect(patch.bookmarks).toBeUndefined();
      }
      expect((await write(url, payload)).statusCode).toBe(409);
      const [a, b, c, work] = ids;
      const preserveSlots = true;
      const old = await snapshot();
      const input = { revision: old.revision, ids: [a], action: "favorite" };
      expect((await app.inject({ method: "POST", url: url + "/bulk", payload: input, headers })).statusCode).toBe(401);
      expect((await app.inject({ method: "POST", url: url + "/bulk", payload: input, cookies, headers: { ...headers, "sec-fetch-site": "cross-site" } })).statusCode).toBe(403);
      expect((await bulk("reorder", [a, work], { preserveSlots })).statusCode).toBe(400);
      expect((await bulk("reorder", [a, a], { preserveSlots })).statusCode).toBe(400);
      expect((await bulk("favorite", [a], { preserveSlots })).statusCode).toBe(400);
      expect(await snapshot()).toEqual(old);
      const ordered = await bulk("reorder", [c, a], { preserveSlots });
      expect(ordered.statusCode).toBe(200);
      expect(ordered.json().order.positions.length).toBeGreaterThan(0);
      const current = await snapshot();
      expect(mergeBookmarks(old, ordered.json())).toEqual(current);
      expect(() => mergeBookmarks(current, ordered.json())).toThrow(/versions changed/);
      expect(current.bookmarks.filter(link => link.workspaceId === "home").map(link => link.id)).toEqual([c, b, a]);
      expect(current.bookmarks.find(link => link.id === work)).toEqual(old.bookmarks.find(link => link.id === work));
      const swapped = await bulk("reorder", [b, c], { preserveSlots });
      expect(swapped.json().order.positions).toEqual([[b, 0], [c, 1]]);
      const pinned = await bulk("favorite", [a]);
      expect(pinned.json().changedBookmarks).toMatchObject([{ id: a, favorite: true }]);
      expect(mergeBookmarks(mergeBookmarks(current, swapped.json()), pinned.json())).toEqual(await snapshot());
      expect((await bulk("delete", [a])).statusCode).toBe(400);
      const trashed = await bulk("trash", [a]);
      expect(trashed.json().changedBookmarks[0].deletedAt).toBeTruthy();
      expect((await bulk("reorder", [a, c], { preserveSlots })).statusCode).toBe(400);
      const removed = await bulk("delete", [a]);
      expect(removed.json()).toEqual({ previousRevision: trashed.json().revision, revision: (await snapshot()).revision, removedBookmarkIds: [a], changedBookmarks: [] });
      const legacy = await send(url + "/bulk", { revision: (await snapshot()).revision, ids: [c, b], action: "reorder" });
      expect(legacy.json()).toEqual(await snapshot());
    } finally {
      await prisma.resource.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it("upgrades legacy Work data and protects timesheet saves, privacy, and backup restore", async () => {
    const original = await snapshot();
    try {
      const legacy = JSON.parse(JSON.stringify(original.data));
      delete legacy.workspaces.work.timesheetWeeks;
      await prisma.homepageState.update({ where: { id: "main" }, data: { data: legacy } });
      await initializeHomepage(prisma);
      await initializeHomepage(prisma);
      const state = await snapshot();
      expect(state.data.workspaces.work.timesheetWeeks).toEqual([]);
      expect(state.data.workspaces.work.layout).toEqual(original.data.workspaces.work.layout);
      const week = { weekStart: "2026-09-21", days: ["Reviewed sample tickets", "Wrote test cases", "", "", ""] as [string, string, string, string, string] };
      state.data.workspaces.work.timesheetWeeks = [week];
      expect((await send("/api/homepage/state", { revision: state.revision, data: state.data })).statusCode).toBe(200);
      expect((await send("/api/homepage/state", { revision: state.revision, data: state.data })).statusCode).toBe(409);
      const saved = await snapshot();
      expect(saved.data.workspaces.work.timesheetWeeks).toEqual([week]);
      expect(saved.data.workspaces.home).toEqual(original.data.workspaces.home);
      expect(saved.data.workspaces.work.savedNotes).toEqual(original.data.workspaces.work.savedNotes);
      const invalid = structuredClone(saved.data);
      invalid.workspaces.work.timesheetWeeks.push(week);
      expect((await send("/api/homepage/state", { revision: saved.revision, data: invalid })).statusCode).toBe(400);
      expect((await snapshot()).revision).toBe(saved.revision);
      expect((await app.inject({ method: "POST", url: "/api/homepage/state", payload: { revision: saved.revision, data: saved.data } })).statusCode).toBe(401);
      expect((await app.inject({ url: "/api/status" })).body).not.toContain(week.days[0]);
      const exported = await send("/api/config/export", undefined);
      const decoded = decodeBackup(exported.json().archive);
      expect(decoded.manifest.homepage.workspaces.work.timesheetWeeks).toEqual([week]);
      const oldManifest = JSON.parse(JSON.stringify(decoded.manifest));
      delete oldManifest.homepage.workspaces.work.timesheetWeeks;
      expect(decodeBackup(encodeBackup(oldManifest, decoded.assets).toString("base64")).manifest.homepage.workspaces.work.timesheetWeeks).toEqual([]);
      saved.data.workspaces.work.timesheetWeeks = [];
      expect((await send("/api/homepage/state", { revision: saved.revision, data: saved.data })).statusCode).toBe(200);
      const latest = await snapshot();
      await prisma.$transaction(tx => restoreConfiguration(tx, decoded.manifest, decoded.assets, latest.revision));
      expect((await snapshot()).data.workspaces.work.timesheetWeeks).toEqual([week]);
    } finally {
      expect((await send("/api/homepage/state", { revision: (await snapshot()).revision, data: original.data })).statusCode).toBe(200);
    }
  });
  it("persists bundled background choices per workspace and preserves them through backup restore", async () => {
    const original = await snapshot();
    try {
      for (const preset of builtInBackgrounds) {
        const current = await snapshot();
        current.data.workspaces.home.layout.background = preset.id;
        const saved = await send("/api/homepage/state", { revision: current.revision, data: current.data });
        expect(saved.statusCode).toBe(200);
        const next = await snapshot();
        expect(next.data.workspaces.home.layout.background).toBe(preset.id);
        expect(next.data.workspaces.work).toEqual(original.data.workspaces.work);
      }
      const exported = await send("/api/config/export", undefined);
      const decoded = decodeBackup(exported.json().archive);
      expect(decoded.manifest.homepage.workspaces.home.layout.background).toBe("wallpaper:graphite");
      expect(decoded.assets).toHaveLength(0);
      const current = await snapshot();
      current.data.workspaces.home.layout.background = "none";
      expect((await send("/api/homepage/state", { revision: current.revision, data: current.data })).statusCode).toBe(200);
      const latest = await snapshot();
      await prisma.$transaction(tx => restoreConfiguration(tx, decoded.manifest, decoded.assets, latest.revision));
      expect((await snapshot()).data.workspaces.home.layout.background).toBe("wallpaper:graphite");
      const invalid = await snapshot();
      invalid.data.workspaces.home.layout.background = "wallpaper:unknown";
      expect((await send("/api/homepage/state", { revision: invalid.revision, data: invalid.data })).statusCode).toBe(400);
      expect((await snapshot()).revision).toBe(invalid.revision);
    } finally {
      expect((await send("/api/homepage/state", { revision: (await snapshot()).revision, data: original.data })).statusCode).toBe(200);
    }
  });
  it("serves overlapping homepage and settings refreshes without database timeouts", async () => {
    const paths = ["/api/homepage", "/api/homepage", "/api/settings", "/api/config/revision", "/api/dashboard", "/api/home/summary"];
    for (let round = 0; round < 3; round++) {
      const responses = await Promise.all(paths.map(url => app.inject({ url, cookies })));
      expect(responses.map((response, index) => ({ path: paths[index], status: response.statusCode }))).toEqual(
        paths.map(path => ({ path, status: 200 })),
      );
      const snapshots = responses.slice(0, 2).map(response => response.json<HomepageSnapshot>());
      expect(snapshots[0]).toEqual(snapshots[1]);
    }
  }, 20_000);

  it("returns a compact state save while preserving legacy snapshots and revision checks", async () => {
    const before = await snapshot();
    const data = structuredClone(before.data);
    data.workspaces.work.notes = "Compact save";
    const compact = await app.inject({
      method: "POST",
      url: "/api/homepage/state",
      headers: { prefer: "return=minimal" },
      cookies,
      payload: { revision: before.revision, data },
    });
    expect(compact.statusCode).toBe(200);
    expect(compact.json()).toEqual({ revision: expect.any(Number), data });
    expect(compact.json().revision).toBeGreaterThan(before.revision);
    expect((await snapshot()).revision).toBe(compact.json().revision);
    expect((await send("/api/homepage/state", { revision: compact.json().revision, data })).json()).toEqual({
      revision: expect.any(Number), data, bookmarks: expect.any(Array), assets: expect.any(Array),
    });
    expect((await app.inject({
      method: "POST", url: "/api/homepage/state", headers: { prefer: "return=minimal" }, cookies,
      payload: { revision: before.revision, data },
    })).statusCode).toBe(409);
    expect((await app.inject({
      method: "POST", url: "/api/homepage/state", headers: { prefer: "return=minimal" },
      payload: { revision: before.revision, data },
    })).statusCode).toBe(401);
  });

  it("can replace malformed saved data with a valid state", async () => {
    const before = await snapshot();
    await prisma.homepageState.update({
      where: { id: "main" },
      data: { data: { ...before.data, prompts: null } },
    });
    try {
      const damaged = await prisma.homepageState.findUniqueOrThrow({ where: { id: "main" } });
      const repaired = await app.inject({
        method: "POST", url: "/api/homepage/state", headers: { prefer: "return=minimal" }, cookies,
        payload: { revision: damaged.revision, data: before.data },
      });
      expect(repaired.statusCode).toBe(200);
      expect((await snapshot()).data).toEqual(before.data);
    } finally {
      await prisma.homepageState.update({ where: { id: "main" }, data: { data: before.data } });
    }
  });

  it("authenticates new routes and enforces origin and reauthentication", async () => {
    expect((await app.inject({ url: "/api/homepage" })).statusCode).toBe(401);
    expect(
      (await send("/api/config/export", undefined, sessionOnly)).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/homepage/state",
          cookies,
          headers: { origin: "https://evil.example" },
          payload: { revision: 0, data: defaultHomepage() },
        })
      ).statusCode,
    ).toBe(403);
  });
  it("backfills legacy bookmarks idempotently without changing IDs or groups", async () => {
    await prisma.systemConfig.delete({
      where: { key: "homepage_v1_backfill" },
    });
    const group = await prisma.dashboardGroup.create({
      data: { name: "Browser links" },
    });
    const b = await prisma.resource.create({
      data: {
        name: "Legacy",
        kind: "website",
        url: "https://example.com/legacy",
        monitoringMode: "disabled",
        groupId: group.id,
      },
    });
    await initializeHomepage(prisma);
    const first = await prisma.resource.findUniqueOrThrow({
      where: { id: b.id },
    });
    expect(first.purpose).toBe("bookmark");
    expect(first.groupId).toBe(group.id);
    expect(first.collectionId).toBe(group.id);
    await initializeHomepage(prisma);
    expect(await prisma.resource.count({ where: { id: b.id } })).toBe(1);
  });
  it("saves workspaces, detects concurrent edits, and creates unmonitored bookmarks", async () => {
    const before = await snapshot();
    before.data.workspaces.work.notes = "Keep my draft";
    before.data.prompts.push({
      id: "test-prompt",
      workspaceId: "work",
      title: "Review",
      text: "Review these selected notes.",
    });
    expect(
      (
        await send("/api/homepage/state", {
          revision: before.revision,
          data: before.data,
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await send("/api/homepage/state", {
          revision: before.revision,
          data: defaultHomepage(),
        })
      ).statusCode,
    ).toBe(409);
    const next = await snapshot();
    const response = await send("/api/homepage/bookmarks", {
      revision: next.revision,
      bookmark: {
        name: "ChatGPT",
        url: "https://chatgpt.com/",
        workspaceId: "work",
        favorite: true,
      },
    });
    expect(response.statusCode).toBe(200);
    const b = response
      .json<HomepageSnapshot>()
      .bookmarks.find((b) => b.name === "ChatGPT")!;
    expect(
      await prisma.healthCheck.count({ where: { resourceId: b.id } }),
    ).toBe(0);
    expect(
      (await prisma.resource.findUniqueOrThrow({ where: { id: b.id } }))
        .monitoringMode,
    ).toBe("disabled");
    const patch = await app.inject({
      method: "PATCH",
      url: `/api/resources/${b.id}`,
      cookies,
      payload: { monitoringMode: "auto" },
    });
    expect(patch.statusCode).toBe(409);
    const revision = (await snapshot()).revision;
    expect(
      (
        await send("/api/homepage/bookmarks", {
          revision,
          bookmark: {
            name: "Unsafe",
            url: "javascript:alert(1)",
            workspaceId: "home",
          },
        })
      ).statusCode,
    ).toBe(400);
    expect((await snapshot()).revision).toBe(revision);
  });
  it("validates nested collections and refuses deleting occupied collections", async () => {
    const before = await snapshot();
    before.data.collections.push(
      {
        id: "parent",
        name: "Parent",
        parentId: null,
        workspaceId: "work",
        sortOrder: 0,
      },
      {
        id: "child",
        name: "Child",
        parentId: "parent",
        workspaceId: "work",
        sortOrder: 1,
      },
    );
    let r = await send("/api/homepage/state", {
      revision: before.revision,
      data: before.data,
    });
    expect(r.statusCode).toBe(200);
    const next = r.json<HomepageSnapshot>();
    r = await send("/api/homepage/bookmarks", {
      revision: next.revision,
      bookmark: {
        name: "Nested",
        url: "https://example.com/nested",
        workspaceId: "work",
        collectionId: "child",
      },
    });
    expect(r.statusCode).toBe(200);
    const occupied = r.json<HomepageSnapshot>();
    occupied.data.collections = occupied.data.collections.filter(
      (c) => c.id !== "child",
    );
    expect(
      (
        await send("/api/homepage/state", {
          revision: occupied.revision,
          data: occupied.data,
        })
      ).statusCode,
    ).toBe(400);
    before.data.collections[before.data.collections.length - 2].parentId =
      "child";
    expect(
      (
        await send("/api/homepage/state", {
          revision: (await snapshot()).revision,
          data: before.data,
        })
      ).statusCode,
    ).toBe(400);
  });
  it("previews HTML imports inertly, preserves folders, skips duplicates, and protects undo", async () => {
    const html =
      '<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p><DT><H3>Research &amp; reading</H3><DL><p><DT><A HREF="https://example.com/a?q=1#section">A &amp; B</A><DT><H3>Nested</H3><DL><p><DT><A HREF="https://example.com/b">Second</A></DL><p></DL><p></DL><script>throw 1</script>';
    const entries = parseBookmarkHtml(html);
    expect(entries[0].folders).toEqual(["Research & reading"]);
    expect(entries[1].folders).toEqual(["Research & reading", "Nested"]);
    const preview = await send("/api/homepage/bookmarks/import/preview", {
      html,
      workspaceId: "home",
      revision: (await snapshot()).revision,
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json().additions).toBe(2);
    const applied = await send("/api/homepage/bookmarks/import/apply", {
      token: preview.json().token,
    });
    expect(applied.statusCode).toBe(200);
    expect(
      (
        await send("/api/homepage/bookmarks/import/apply", {
          token: preview.json().token,
        })
      ).statusCode,
    ).toBe(400);
    const next = await snapshot();
    const again = await send("/api/homepage/bookmarks/import/preview", {
      html,
      workspaceId: "home",
      revision: next.revision,
    });
    expect(again.json().duplicates).toBe(2);
    next.data.workspaces.home.notes = "Another edit";
    await send("/api/homepage/state", {
      revision: next.revision,
      data: next.data,
    });
    expect(
      (
        await send("/api/homepage/bookmarks/import/undo", {
          token: applied.json().undoToken,
        })
      ).statusCode,
    ).toBe(409);
    const exported = await app.inject({
      url: "/api/homepage/bookmarks/export?workspaceId=home&format=html",
      cookies,
    });
    expect(
      parseBookmarkHtml(exported.json().content).find(
        (e) => e.name === "Second",
      )?.folders,
    ).toEqual(["Research & reading", "Nested"]);
    expect(() =>
      parseBookmarkHtml('<DL><A HREF="javascript:alert(1)">X</A></DL>'),
    ).toThrow();
  });
  it("trashes, restores and deletes only explicitly trashed bookmarks", async () => {
    let state = await snapshot();
    const id = state.bookmarks[0].id;
    expect(
      (
        await send("/api/homepage/bookmarks/bulk", {
          revision: state.revision,
          ids: [id],
          action: "delete",
        })
      ).statusCode,
    ).toBe(400);
    const trash = await send("/api/homepage/bookmarks/bulk", {
      revision: state.revision,
      ids: [id],
      action: "trash",
    });
    expect(trash.statusCode).toBe(200);
    state = trash.json();
    expect(state.bookmarks.find((b) => b.id === id)?.deletedAt).toBeTruthy();
    const restore = await send("/api/homepage/bookmarks/bulk", {
      revision: state.revision,
      ids: [id],
      action: "restore",
    });
    expect(restore.statusCode).toBe(200);
    expect(
      restore.json<HomepageSnapshot>().bookmarks.find((b) => b.id === id)
        ?.deletedAt,
    ).toBeNull();
  });
  it("tracks legacy configuration writes but not telemetry as revision changes", async () => {
    const service = await prisma.resource.create({
      data: {
        name: "Service",
        kind: "website",
        url: "https://example.com",
        monitoringMode: "auto",
      },
    });
    const check = await prisma.healthCheck.create({
      data: {
        resourceId: service.id,
        type: "http",
        target: "https://example.com",
      },
    });
    let revision = (await snapshot()).revision;
    await prisma.healthCheck.update({
      where: { id: check.id },
      data: { latestStatus: "online", latestCheckedAt: new Date() },
    });
    expect((await snapshot()).revision).toBe(revision);
    await prisma.healthCheck.update({
      where: { id: check.id },
      data: { timeoutMs: 5000 },
    });
    expect((await snapshot()).revision).toBeGreaterThan(revision);
    revision = (await snapshot()).revision;
    await prisma.resource.update({
      where: { id: service.id },
      data: { name: "Changed" },
    });
    expect((await snapshot()).revision).toBeGreaterThan(revision);
  });
  it("validates background pixels, includes assets in restores, and rejects malformed or oversized archives", async () => {
    const chunk = (type: string, data: Buffer) => {
      const bytes = Buffer.concat([Buffer.from(type), data]);
      let crc = 0xffffffff;
      for (const byte of bytes) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++)
          crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
      const result = Buffer.alloc(data.length + 12);
      result.writeUInt32BE(data.length);
      bytes.copy(result, 4);
      result.writeUInt32BE((crc ^ 0xffffffff) >>> 0, result.length - 4);
      return result;
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(1);
    header.writeUInt32BE(1, 4);
    header[8] = 8;
    header[9] = 6;
    const png = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(Buffer.from([0, 20, 40, 60, 255]))),
      chunk("IEND", Buffer.alloc(0)),
    ]);
    expect(() => validateBackground(png)).not.toThrow();
    const corrupt = Buffer.from(png);
    corrupt[corrupt.length - 1] ^= 1;
    expect(() => validateBackground(corrupt)).toThrow();
    expect(() =>
      validateBackground(Buffer.alloc(4 * 1024 * 1024 + 1)),
    ).toThrow();
    const uploaded = await send("/api/homepage/assets", {
      revision: (await snapshot()).revision,
      body: png.toString("base64"),
    });
    expect(uploaded.statusCode).toBe(200);
    const current = uploaded.json().snapshot as HomepageSnapshot;
    current.data.workspaces.home.layout.background = `asset:${uploaded.json().id}`;
    expect(
      (
        await send("/api/homepage/state", {
          revision: current.revision,
          data: current.data,
        })
      ).statusCode,
    ).toBe(200);
    const exported = await send("/api/config/export", undefined);
    const decoded = decodeBackup(exported.json().archive);
    expect(decoded.assets[0].body).toEqual(png);
    expect(() =>
      decodeBackup(
        Buffer.from(zipSync({ "manifest.json": strToU8("{broken") })).toString(
          "base64",
        ),
      ),
    ).toThrow();
    expect(() =>
      decodeBackup(
        Buffer.from(
          zipSync({ "manifest.json": new Uint8Array(8 * 1024 * 1024 + 1) }),
        ).toString("base64"),
      ),
    ).toThrow();
    expect(() =>
      decodeBackup(encodeBackup(decoded.manifest, []).toString("base64")),
    ).toThrow();
    expect(
      (await app.inject({ url: `/api/homepage/assets/${uploaded.json().id}` }))
        .statusCode,
    ).toBe(401);
  });
  it("rejects forged ZIP sizes, overlapping entries, recompression and checksum corruption before restore", async () => {
    const exported = await send("/api/config/export", undefined);
    const original = Buffer.from(exported.json().archive, "base64");
    const central = original.readUInt32LE(original.length - 6);
    const forged = Buffer.from(original);
    forged.writeUInt32LE(1, central + 24);
    expect(() => decodeBackup(forged.toString("base64"))).toThrow(/Invalid, unsafe/);
    const altered = Buffer.from(original);
    altered[30 + altered.readUInt16LE(26)] ^= 1;
    expect(() => decodeBackup(altered.toString("base64"))).toThrow(/Invalid, unsafe/);
    const overlap = Buffer.from(original);
    const second = central + 46 + overlap.readUInt16LE(central + 28) + overlap.readUInt16LE(central + 30) + overlap.readUInt16LE(central + 32);
    expect(second).toBeLessThan(original.length - 22);
    overlap.writeUInt32LE(0, second + 42);
    expect(() => decodeBackup(overlap.toString("base64"))).toThrow(/Invalid, unsafe/);
    const decoded = decodeBackup(original.toString("base64"));
    const compressed = zipSync({ "manifest.json": strToU8(JSON.stringify(decoded.manifest)) }, { level: 6 });
    expect(() => decodeBackup(Buffer.from(compressed).toString("base64"))).toThrow(/without recompressing/);
    const before = await snapshot();
    expect((await send("/api/config/import/preview", { archive: forged.toString("base64") })).statusCode).toBe(400);
    expect(await snapshot()).toEqual(before);
  });
  it("exports only allowlisted configuration, rejects unsafe archives and restores transactionally", async () => {
    await prisma.systemConfig.create({
      data: { key: "test_secret_do_not_export", value: "SENTINEL_SECRET" },
    });
    const exported = await send("/api/config/export", undefined);
    expect(exported.statusCode).toBe(200);
    const { archive } = exported.json();
    const decoded = decodeBackup(archive);
    expect(JSON.stringify(decoded.manifest)).not.toContain("SENTINEL_SECRET");
    expect(JSON.stringify(decoded.manifest)).not.toContain("latestStatus");
    expect(decoded.manifest.homepage.prompts).toHaveLength(1);
    expect(() =>
      decodeBackup(
        Buffer.from(zipSync({ "../escape": strToU8("bad") })).toString(
          "base64",
        ),
      ),
    ).toThrow();
    const unsupported = { ...decoded.manifest, version: 999 };
    expect(() =>
      decodeBackup(
        Buffer.from(
          zipSync({ "manifest.json": strToU8(JSON.stringify(unsupported)) }),
        ).toString("base64"),
      ),
    ).toThrow();
    const missing = structuredClone(decoded.manifest);
    missing.resources[0].groupId = "cmissinggroup0000000000000";
    expect(() =>
      decodeBackup(encodeBackup(missing, decoded.assets).toString("base64")),
    ).toThrow();
    const preview = await send("/api/config/import/preview", { archive });
    expect(preview.statusCode).toBe(200);
    const current = await send("/api/config/export", undefined);
    expect(
      (
        await send("/api/config/import/apply", {
          token: preview.json().token,
          exportToken: current.json().exportToken,
          downloaded: false,
        })
      ).statusCode,
    ).toBe(400);
    const applied = await send("/api/config/import/apply", {
      token: preview.json().token,
      exportToken: current.json().exportToken,
      downloaded: true,
    });
    expect(applied.statusCode).toBe(200);
    expect(await prisma.homepageAsset.count()).toBe(1);
    expect(
      await prisma.resource.count({
        where: { monitoringMode: { not: "disabled" } },
      }),
    ).toBe(0);
    expect(await prisma.healthCheck.count({ where: { enabled: true } })).toBe(
      0,
    );
    expect(
      (
        await prisma.systemConfig.findUniqueOrThrow({
          where: { key: "test_secret_do_not_export" },
        })
      ).value,
    ).toBe("SENTINEL_SECRET");
    expect(
      JSON.parse(
        (
          await prisma.systemConfig.findUniqueOrThrow({
            where: { key: "api_widget_secret_bindings_v1" },
          })
        ).value,
      ),
    ).toEqual({});
    const before = await snapshot();
    const corrupt = structuredClone(decoded.manifest);
    corrupt.checks[0].resourceId = "cmissingresource00000000000";
    await expect(
      prisma.$transaction((tx) =>
        restoreConfiguration(tx, corrupt, [], before.revision),
      ),
    ).rejects.toThrow();
    expect((await snapshot()).revision).toBe(before.revision);
    expect((await snapshot()).bookmarks).toEqual(before.bookmarks);
    const safety = await send("/api/config/export", undefined);
    const stale = await send("/api/config/import/preview", { archive });
    const changed = await snapshot();
    changed.data.workspaces.home.notes = "New";
    await send("/api/homepage/state", {
      revision: changed.revision,
      data: changed.data,
    });
    expect(
      (
        await send("/api/config/import/apply", {
          token: stale.json().token,
          exportToken: safety.json().exportToken,
          downloaded: true,
        })
      ).statusCode,
    ).toBe(409);
  });
  it("preserves legacy scratchpads and round-trips saved notes with conflict and input validation", async () => {
    const before = await snapshot();
    const legacy = JSON.parse(JSON.stringify(before.data));
    delete legacy.workspaces.home.savedNotes;
    delete legacy.workspaces.work.savedNotes;
    legacy.workspaces.home.notes = "Original scratchpad";
    await prisma.homepageState.update({ where: { id: "main" }, data: { data: legacy } });
    let state = await snapshot();
    expect(state.data.workspaces.home.notes).toBe("Original scratchpad");
    expect(state.data.workspaces.home.savedNotes).toEqual([]);
    const note = { id: "saved-note", title: "A useful thought", text: "Keep this across browsers." };
    state.data.workspaces.home.savedNotes.push(note);
    const saved = await send("/api/homepage/state", { data: state.data, revision: state.revision });
    expect(saved.statusCode).toBe(200);
    expect((await send("/api/homepage/state", { data: state.data, revision: state.revision })).statusCode).toBe(409);
    state = await snapshot();
    expect(state.data.workspaces.home.savedNotes).toEqual([note]);
    expect(state.data.workspaces.home.notes).toBe("Original scratchpad");
    const invalid = structuredClone(state.data);
    invalid.workspaces.home.savedNotes.push(note);
    expect((await send("/api/homepage/state", { data: invalid, revision: state.revision })).statusCode).toBe(400);
    invalid.workspaces.home.savedNotes = [{ ...note, text: "x".repeat(50_001) }];
    expect((await send("/api/homepage/state", { data: invalid, revision: state.revision })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: "/api/homepage/state", payload: { data: state.data, revision: state.revision } })).statusCode).toBe(401);
    const archive = await prisma.$transaction(tx => exportConfiguration(tx));
    const decoded = decodeBackup(encodeBackup(archive.manifest, archive.assets).toString("base64"));
    expect(decoded.manifest.homepage.workspaces.home.savedNotes).toEqual([note]);
    const empty = structuredClone(state.data);
    empty.workspaces.home.savedNotes = [];
    expect((await send("/api/homepage/state", { data: empty, revision: state.revision })).statusCode).toBe(200);
    const latest = await snapshot();
    await prisma.$transaction(tx => restoreConfiguration(tx, decoded.manifest, decoded.assets, latest.revision));
    expect((await snapshot()).data.workspaces.home.savedNotes).toEqual([note]);
  });

  it("upgrades old layouts and preserves presentation and independent shortcuts through saves and backup restore", async () => {
    const before = await snapshot();
    const legacy = JSON.parse(JSON.stringify(before.data));
    for (const workspace of Object.values(legacy.workspaces) as { layout: { widgets: Record<string, unknown>[] } & Record<string, unknown> }[]) {
      for (const widget of workspace.layout.widgets) delete widget.presentation;
      for (const key of ["colorStyle", "spacing", "shortcutStyle", "centerShortcuts", "sidebarShortcuts"]) delete workspace.layout[key];
    }
    await prisma.homepageState.update({ where: { id: "main" }, data: { data: legacy } });
    let state = await snapshot();
    expect(state.data.workspaces.home.layout.widgets.every(w => w.presentation === "section")).toBe(true);
    expect(state.data.workspaces.home.layout).toMatchObject({ colorStyle: "minimal", spacing: "comfortable", shortcutStyle: "tiles", centerShortcuts: null, sidebarShortcuts: null });
    Object.assign(state.data.workspaces.home.layout, {
      accent: "rose", background: "aurora", colorStyle: "soft", spacing: "compact", shortcutStyle: "compact",
      centerShortcuts: { bookmarkIds: ["center-link"], collectionIds: ["center-folder"] },
      sidebarShortcuts: { bookmarkIds: ["sidebar-link"], collectionIds: [] },
    });
    state.data.workspaces.work.layout.widgets.find(w => w.id === "notes")!.presentation = "dropdown";
    expect((await send("/api/homepage/state", { data: state.data, revision: state.revision })).statusCode).toBe(200);
    expect((await send("/api/homepage/state", { data: state.data, revision: state.revision })).statusCode).toBe(409);
    state = await snapshot();
    expect(state.data.workspaces.work.layout.widgets.find(w => w.id === "notes")!.presentation).toBe("dropdown");
    const savedLayout = structuredClone(state.data.workspaces.home.layout);
    expect(savedLayout).toMatchObject({ accent: "blue", background: "none", colorStyle: "minimal" });
    expect(savedLayout.centerShortcuts?.bookmarkIds).toEqual(["center-link"]);
    expect(savedLayout.sidebarShortcuts?.bookmarkIds).toEqual(["sidebar-link"]);
    const invalid = JSON.parse(JSON.stringify(state.data));
    invalid.workspaces.home.layout.widgets[0].presentation = "unknown";
    expect((await send("/api/homepage/state", { data: invalid, revision: state.revision })).statusCode).toBe(400);
    for (const [key, value] of Object.entries({ colorStyle: "rainbow", spacing: "huge", shortcutStyle: "script", centerShortcuts: { bookmarkIds: ["<script>"], collectionIds: [] }, sidebarShortcuts: { bookmarkIds: [], collectionIds: [], url: "https://example.com" } })) {
      const badLayout = structuredClone(state.data);
      Object.assign(badLayout.workspaces.home.layout, { [key]: value });
      expect((await send("/api/homepage/state", { data: badLayout, revision: state.revision })).statusCode).toBe(400);
    }
    const archive = await prisma.$transaction(tx => exportConfiguration(tx));
    const decoded = decodeBackup(encodeBackup(archive.manifest, archive.assets).toString("base64"));
    state.data.workspaces.work.layout.widgets.find(w => w.id === "notes")!.presentation = "section";
    state.data.workspaces.home.layout = defaultHomepage().workspaces.home.layout;
    expect((await send("/api/homepage/state", { data: state.data, revision: state.revision })).statusCode).toBe(200);
    const latest = await snapshot();
    await prisma.$transaction(tx => restoreConfiguration(tx, decoded.manifest, decoded.assets, latest.revision));
    expect((await snapshot()).data.workspaces.work.layout.widgets.find(w => w.id === "notes")!.presentation).toBe("dropdown");
    expect((await snapshot()).data.workspaces.home.layout).toEqual(savedLayout);
    const oldManifest = JSON.parse(JSON.stringify(archive.manifest));
    oldManifest.homepage = legacy;
    const oldArchive = decodeBackup(encodeBackup(oldManifest, archive.assets).toString("base64"));
    expect(oldArchive.manifest.homepage.workspaces.work.layout.widgets.every(w => w.presentation === "section")).toBe(true);
    expect(oldArchive.manifest.homepage.workspaces.home.layout.centerShortcuts).toBeNull();
  });

});
