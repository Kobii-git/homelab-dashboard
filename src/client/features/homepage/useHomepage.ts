import { useEffect, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";
import type { BookmarkPatch, HomepageData, HomepageSnapshot } from "../../../shared/homepage";
import { apiGet, apiSend, ApiResponseError } from "../../lib/api";

// SQLite BINARY compares UTF-8 in code point order. JS compares UTF-16 code
// units, which differs for supplementary characters such as emoji.
function compareText(a: string, b: string) {
  if (a === b) return 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const difference = a.codePointAt(i)! - b.codePointAt(i)!;
    if (difference) return difference;
  }
  return a.length - b.length;
}

export function mergeBookmarks(base: HomepageSnapshot, patch: BookmarkPatch): HomepageSnapshot {
  if (patch.previousRevision !== base.revision || patch.revision <= base.revision) throw new Error("Bookmark versions changed. Reload saved data.");
  const links = new Map(base.bookmarks.map(link => [link.id, link]));
  for (const id of patch.removedBookmarkIds) links.delete(id);
  for (const link of patch.changedBookmarks) links.set(link.id, link);
  if (patch.order) {
    for (const [id, sortOrder] of patch.order.positions) {
      const link = links.get(id);
      if (!link) throw new Error("Bookmark list changed. Reload saved data.");
      links.set(id, { ...link, sortOrder, updatedAt: patch.order.updatedAt });
    }
  }
  const bookmarks = [...links.values()].sort((a, b) => a.sortOrder - b.sortOrder ||
    compareText(a.name, b.name) || compareText(a.id, b.id));
  return { ...base, revision: patch.revision, bookmarks };
}

let cachedSnapshot: HomepageSnapshot | null = null;
let snapshotRequest: Promise<void> | null = null;
let snapshotAbort: AbortController | null = null;
let cacheGeneration = 0;
let snapshotError: string | null = null;
let loadedAt: string | null = null;
let saving = false;
let refreshAfterSave = false;
let verifyBeforeSave = false;
const snapshotListeners = new Set<() => void>();
export type HomepageChangedDetail = { source: "local"; revision: number; bookmarksChanged: boolean; previousRevision?: number };
function subscribeSnapshot(listener: () => void) {
  snapshotListeners.add(listener);
  return () => { snapshotListeners.delete(listener); };
}
function notifySnapshot() { snapshotListeners.forEach(listener => listener()); }
function publishSnapshot(update: SetStateAction<HomepageSnapshot | null>) {
  const next = typeof update === "function" ? update(cachedSnapshot) : update;
  if (next === cachedSnapshot) return;
  cachedSnapshot = next;
  notifySnapshot();
}
// Called only after session, setup and revision validation, before editors mount.
export function restoreHomepage(snapshot: HomepageSnapshot) {
  if (cachedSnapshot || snapshotRequest || saving) return;
  loadedAt = new Date().toISOString();
  publishSnapshot(snapshot);
}
export function getHomepageRevision() { return cachedSnapshot?.revision; }
export function advanceHomepageRevision(previous: number | undefined, revision: number | undefined) {
  if (cachedSnapshot && cachedSnapshot.revision === previous && revision !== undefined && revision > cachedSnapshot.revision) publishSnapshot({ ...cachedSnapshot, revision });
}
export function refreshHomepage(): Promise<void> { return readHomepage(false); }
// A service write changes the shared revision. A read that started before the
// write cannot confirm the new snapshot, and a save owns its own conflict read.
export function refreshAfterServiceWrite(): Promise<void> {
  if (saving) {
    refreshAfterSave = true;
    return Promise.resolve();
  }
  snapshotAbort?.abort();
  snapshotRequest = null;
  return refreshHomepage();
}
function readHomepage(duringSave: boolean): Promise<void> {
  if (snapshotRequest) return snapshotRequest;
  if (saving && !duringSave) return Promise.resolve();
  const generation = cacheGeneration;
  const controller = new AbortController();
  snapshotAbort = controller;
  const request = apiGet<HomepageSnapshot>("/api/homepage", { signal: controller.signal }).then(next => {
    if (generation !== cacheGeneration || controller.signal.aborted || (saving && !duringSave)) return;
    // Equal revisions contain identical saved state; preserve object identity and local drafts.
    if (!cachedSnapshot || next.revision > cachedSnapshot.revision) publishSnapshot(next);
    snapshotError = null;
    verifyBeforeSave = false;
    loadedAt = new Date().toISOString();
    notifySnapshot();
  }).catch(e => {
    if (generation !== cacheGeneration || controller.signal.aborted) return;
    snapshotError = e instanceof Error ? e.message : "Connection unavailable; your drafts are preserved.";
    notifySnapshot();
  }).finally(() => { if (snapshotRequest === request) { snapshotRequest = null; snapshotAbort = null; } });
  snapshotRequest = request;
  return request;
}
export function clearHomepageCache() {
  cacheGeneration += 1;
  snapshotAbort?.abort();
  snapshotAbort = null;
  snapshotRequest = null;
  snapshotError = null;
  loadedAt = null;
  saving = false;
  refreshAfterSave = false;
  verifyBeforeSave = false;
  publishSnapshot(null);
  notifySnapshot();
}
export function useHomepageSnapshot(enabled = true) {
  return useSyncExternalStore(subscribeSnapshot, () => enabled ? cachedSnapshot : null, () => null);
}
export function useHomepageError() {
  return useSyncExternalStore(subscribeSnapshot, () => snapshotError, () => null);
}
export function useHomepage() {
  const snapshot = useHomepageSnapshot();
  const error = useHomepageError();
  const lastLoadedAt = useSyncExternalStore(subscribeSnapshot, () => loadedAt, () => null);
  const setSnapshot: Dispatch<SetStateAction<HomepageSnapshot | null>> = publishSnapshot;
  const busy = useSyncExternalStore(subscribeSnapshot, () => saving);
  useEffect(() => { if (!cachedSnapshot) void refreshHomepage(); }, []);
  async function mutate(path: string, body: object): Promise<HomepageSnapshot> {
    const generation = cacheGeneration;
    if (verifyBeforeSave) {
      await refreshHomepage();
      if (generation !== cacheGeneration || verifyBeforeSave) throw new Error("Check the saved version before trying again.");
      if ("revision" in body && cachedSnapshot?.revision !== body.revision) {
        throw new ApiResponseError("Configuration changed on another device. Review the saved version before saving again.", 409);
      }
    }
    if (saving) throw new Error("A save is already in progress");
    saving = true;
    // A read started before this save cannot supersede its result.
    snapshotAbort?.abort();
    snapshotRequest = null;
    snapshotError = null;
    notifySnapshot();
    try {
      const base = cachedSnapshot;
      const matches = base && "revision" in body && base.revision === body.revision;
      const minimal = { Prefer: "return=minimal" };
      let next: HomepageSnapshot;
      if (matches && path === "/api/homepage/state") {
        next = { ...base, ...await apiSend<Pick<HomepageSnapshot, "revision" | "data">>(path, "POST", body, minimal) };
      } else if (matches && (path === "/api/homepage/bookmarks" || path === "/api/homepage/bookmarks/bulk")) {
        const saved = await apiSend<BookmarkPatch | HomepageSnapshot>(path, "POST", body, minimal);
        next = "changedBookmarks" in saved ? mergeBookmarks(base, saved) : saved;
      } else {
        next = await apiSend<HomepageSnapshot>(path, "POST", body);
      }
      if (generation === cacheGeneration) {
        loadedAt = new Date().toISOString();
        publishSnapshot(current => current && current.revision > next.revision ? current : next);
        window.dispatchEvent(new CustomEvent<HomepageChangedDetail>("homepage:changed", {
          detail: { source: "local", previousRevision: base?.revision, revision: next.revision, bookmarksChanged: path.startsWith("/api/homepage/bookmarks") },
        }));
      }
      return next;
    } catch (e) {
      // The editor owns write errors. Never replay an ambiguous write over newer data.
      if (generation === cacheGeneration && (!(e instanceof ApiResponseError) || e.status >= 500 || e.status === 409)) {
        verifyBeforeSave = true;
        if (e instanceof ApiResponseError && e.status === 409) {
          await readHomepage(true);
        }
      }
      throw e;
    } finally {
      if (generation === cacheGeneration) {
        saving = false;
        notifySnapshot();
        if (refreshAfterSave) {
          refreshAfterSave = false;
          void refreshHomepage();
        }
      }
    }
  }
  return { snapshot, setSnapshot, refresh: refreshHomepage, mutate, busy, error, lastLoadedAt,
    saveData: (data: HomepageData, revision: number) => mutate("/api/homepage/state", { data, revision }),
  };
}
export type HomepageController = ReturnType<typeof useHomepage>;
export function download(name: string, body: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export async function fileBase64(file: Blob) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 16_384)
    text += String.fromCharCode(...bytes.subarray(i, i + 16_384));
  return btoa(text);
}

// getRandomValues remains available on the supported private HTTP origin.
export function newHomepageId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
}
