import type { HomepageSnapshot, WorkspaceId } from "../../shared/homepage";
import type { DashboardResource, DashboardGroupDto } from "../../shared/types";
import type { DashboardDto, SystemSettingsDto, DashboardUtilitiesSummaryDto } from "./api";
import { statusFor } from "./format";

export type CacheAccess = { key: string; revision: number; expiresAt: number };
export type Directory = {
  groups: (Omit<DashboardGroupDto, "resources"> & { resources: Entry[] })[];
  ungroupedResources: Entry[];
};
type Entry = Omit<DashboardResource, "healthChecks" | "notes">;
export type ServiceSummary = Omit<DashboardDto, "groups" | "ungroupedResources"> & {
  directory?: Directory;
  directoryVersion: string;
  directoryRevision: number | null;
  signals: Pick<DashboardResource, "id" | "healthChecks" | "notes">[];
};
export type SavedDirectory = { directory: Directory; version: string; revision: number; checkedAt: number };
export type OfflineLink = { name: string; url: string; group: string; favorite: boolean; status?: string };
export type OfflineHome = {
  links: Record<WorkspaceId, OfflineLink[]>;
  notes?: Record<WorkspaceId, { title: string; text: string }[]>;
  weeks?: HomepageSnapshot["data"]["workspaces"]["work"]["timesheetWeeks"];
};
export type OfflineCopy = OfflineHome & {
  savedAt: number; expiresAt: number; services: OfflineLink[]; checkedAt?: number;
};
type Sections = {
  home: HomepageSnapshot;
  "background-home": { asset: string; png: string };
  "background-work": { asset: string; png: string };
  settings: SystemSettingsDto;
  services: SavedDirectory;
  utilities: { config: string; value: DashboardUtilitiesSummaryDto; loadedAt: number };
};
type Section = keyof Sections;
type Sealed = { iv: Uint8Array<ArrayBuffer>; bytes: ArrayBuffer };
type Profile = {
  id: string; expiresAt: number; includeNotes: boolean; proof: Sealed;
  offline?: { salt: Uint8Array<ArrayBuffer>; wrapped: Sealed };
};
type Row = { id: string; revision: number; time: number; data: Sealed; offline?: Sealed };
export type DeviceSession = { profile: Profile; key: CryptoKey; offlineKey?: CryptoKey; initialRevision: number };

export const cacheMarker = "homelab-dashboard-cache-v1";
const encoder = new TextEncoder();
const maxBytes = 16 * 1024 * 1024;
export function cacheSupported() {
  try { return location.protocol === "https:" && Boolean(crypto.subtle && window.indexedDB && window.localStorage); }
  catch { return false; }
}
export function cacheId() {
  try { return cacheSupported() ? localStorage.getItem(cacheMarker) : null; }
  catch { return null; }
}

// Close every transaction's connection. Neither a blocked upgrade nor an unresponsive
// storage provider should hold up the ordinary online path.
function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, result: (value: T) => void) => void) {
  return new Promise<T>((resolve, reject) => {
    let expired = false;
    let tx: IDBTransaction | undefined;
    const request = indexedDB.open(cacheMarker, 1);
    const timer = window.setTimeout(() => {
      expired = true;
      try { tx?.abort(); } catch { /* Already closed. */ }
      reject(new Error("Device storage timed out."));
    }, 1500);
    const fail = () => { clearTimeout(timer); reject(new Error("Device storage unavailable.")); };
    request.onupgradeneeded = () => request.result.createObjectStore("cache");
    request.onerror = fail;
    request.onsuccess = () => {
      const db = request.result;
      if (expired) { db.close(); return; }
      try {
        tx = db.transaction("cache", mode);
        let value: T;
        tx.oncomplete = () => { clearTimeout(timer); resolve(value); };
        tx.onabort = fail;
        run(tx.objectStore("cache"), result => { value = result; });
      } catch { fail(); }
      finally { db.close(); }
    };
  });
}
function read<T>(name: string) {
  return transaction<T | undefined>("readonly", (store, result) => {
    const request = store.get(name);
    request.onsuccess = () => result(request.result);
  });
}

export async function removeDeviceCache() {
  const id = cacheId();
  if (!id) return;
  localStorage.removeItem(cacheMarker);
  window.dispatchEvent(new Event("homelab:device-removed"));
  await transaction<void>("readwrite", store => {
    const request = store.get("profile");
    request.onsuccess = () => { if (request.result?.id === id) store.clear(); };
  });
}

function aes(raw: Uint8Array<ArrayBuffer>) {
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
function sessionKey(access: CacheAccess) {
  return aes(Uint8Array.from(atob(access.key), c => c.charCodeAt(0)));
}
async function passphraseKey(passphrase: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey("raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
function label(profile: Pick<Profile, "id" | "expiresAt" | "includeNotes">, kind: string, revision = 0, time = 0) {
  return encoder.encode(JSON.stringify([cacheMarker, profile.id, profile.expiresAt, profile.includeNotes, kind, revision, time]));
}
async function seal(key: CryptoKey, additionalData: Uint8Array<ArrayBuffer>, value: unknown): Promise<Sealed> {
  const content = encoder.encode(JSON.stringify(value));
  if (content.byteLength > maxBytes) throw new Error("Snapshot too large.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, bytes: await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, key, content) };
}
async function open<T>(key: CryptoKey, additionalData: Uint8Array<ArrayBuffer>, sealed: Sealed): Promise<T> {
  if (sealed.bytes.byteLength > maxBytes + 16 || sealed.iv.byteLength !== 12) throw new Error("Invalid snapshot.");
  const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.iv, additionalData }, key, sealed.bytes);
  return JSON.parse(new TextDecoder().decode(bytes));
}

// Only a separate, random read-only projection key can be opened with the
// passphrase. Neither the session key nor authenticated editor data can be unlocked offline.
export async function enroll(access: CacheAccess, passphrase: string | null, includeNotes: boolean, active: () => boolean) {
  const previous = cacheId();
  if (previous) throw new Error("This browser already has a copy. Reload to manage it.");
  const key = await sessionKey(access);
  const meta = { id: crypto.randomUUID(), expiresAt: access.expiresAt, includeNotes: Boolean(passphrase && includeNotes) };
  let offline: Profile["offline"];
  let raw: number[] | null = null;
  if (passphrase !== null) {
    if (passphrase.trim().length < 12 || passphrase.length > 256) throw new Error("Invalid passphrase.");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    raw = Array.from(crypto.getRandomValues(new Uint8Array(32)));
    offline = { salt, wrapped: await seal(await passphraseKey(passphrase, salt), label(meta, "unlock"), raw) };
  }
  const profile: Profile = { ...meta, offline, proof: await seal(key, label(meta, "session"), raw) };
  const offlineKey = raw ? await aes(Uint8Array.from(raw)) : undefined;
  await transaction<void>("readwrite", store => {
    if (!active() || previous !== cacheId() || Date.now() >= profile.expiresAt) return store.transaction.abort();
    // Reserve the marker inside the serialized write, so a second tab cannot
    // replace this profile or leave a new passphrase wrapper after sign-out.
    localStorage.setItem(cacheMarker, profile.id);
    store.clear();
    store.put(profile, "profile");
  }).catch(error => {
    if (cacheId() === profile.id) localStorage.removeItem(cacheMarker);
    throw error;
  });
  if (!active() || profile.id !== cacheId()) throw new Error("Device settings changed.");
  return { profile, key, offlineKey, initialRevision: access.revision };
}

export class InvalidDeviceSession extends Error {}

export async function resumeDevice(id: string, access: CacheAccess): Promise<DeviceSession> {
  const profile = await read<Profile>("profile");
  if (profile?.id !== id || profile.expiresAt !== access.expiresAt || Date.now() >= profile.expiresAt) {
    throw new InvalidDeviceSession("Expired or missing device session.");
  }
  const key = await sessionKey(access);
  const raw = await open<number[] | null>(key, label(profile, "session"), profile.proof).catch(error => {
    // A different session cannot authenticate the saved proof. Storage and
    // other temporary failures leave the encrypted copy available for retry.
    if (error instanceof DOMException && error.name === "OperationError") throw new InvalidDeviceSession();
    throw error;
  });
  return { profile, key, offlineKey: raw ? await aes(Uint8Array.from(raw)) : undefined, initialRevision: access.revision };
}

export async function loadSection<K extends Section>(session: DeviceSession, name: K, revision?: number) {
  const row = await read<Row>(name);
  if (row?.id !== session.profile.id || (revision !== undefined && row.revision !== revision)) return;
  return open<Sections[K]>(session.key, label(session.profile, name, row.revision, row.time), row.data);
}

export async function saveSection<K extends Section>(session: DeviceSession, name: K, value: Sections[K], revision: number,
  projection?: OfflineHome | OfflineLink[], time = Date.now()) {
  const { profile, key, offlineKey } = session;
  const { id } = profile;
  const data = await seal(key, label(profile, name, revision, time), value);
  const offline = offlineKey && projection
    ? await seal(offlineKey, label(profile, "offline-" + name, revision, time), projection) : undefined;
  return transaction<boolean>("readwrite", (store, result) => {
    const request = store.get(name);
    request.onsuccess = () => {
      if (cacheId() !== id || Date.now() >= profile.expiresAt) return result(false);
      const current: Row | undefined = request.result;
      if (current?.id === id && (current.revision > revision || (current.revision === revision && current.time > time))) return result(false);
      store.put({ id, revision, time, data, offline } satisfies Row, name);
      result(true);
    };
  });
}

export function safeLink(url: string) {
  try {
    const target = new URL(url);
    return (target.protocol === "https:" || target.protocol === "http:") && !target.username && !target.password;
  } catch { return false; }
}
export function offlineHome(snapshot: HomepageSnapshot, includeNotes: boolean): OfflineHome {
  const copy: OfflineHome = { links: { home: [], work: [] } };
  const folders = new Map(snapshot.data.collections.map(c => [c.id, c.name]));
  for (const { workspaceId, name, url, favorite, collectionId, deletedAt } of snapshot.bookmarks) {
    if (!deletedAt && safeLink(url)) copy.links[workspaceId].push({ name, url, favorite, group: folders.get(collectionId ?? "") ?? "" });
  }
  if (includeNotes) {
    const { home, work } = snapshot.data.workspaces;
    const notes = (ws: typeof home) => [
      ...(ws.notes ? [{ title: "Scratchpad", text: ws.notes }] : []),
      ...ws.savedNotes.map(({ title, text }) => ({ title, text }))
    ];
    copy.notes = { home: notes(home), work: notes(work) };
    copy.weeks = work.timesheetWeeks;
  }
  return copy;
}
export function offlineServices(dashboard: DashboardDto) {
  const links: OfflineLink[] = [];
  function add(resources: DashboardResource[], group: string) {
    for (const resource of resources) {
      const { url, name, favorite, purpose, deletedAt } = resource;
      if (purpose !== "bookmark" && !deletedAt && url && safeLink(url))
        links.push({ name, url, favorite, group, status: statusFor(resource) });
    }
  }
  add(dashboard.ungroupedResources, "");
  for (const group of dashboard.groups) add(group.resources, group.name);
  return links;
}

export async function offlineProfile() {
  const id = cacheId();
  if (!id) return;
  const profile = await read<Profile>("profile");
  if (profile?.id !== id || id !== cacheId()) return;
  if (Date.now() >= profile.expiresAt) {
    await removeDeviceCache();
    return;
  }
  if (profile.offline) return profile;
}
export async function unlockCopy(passphrase: string): Promise<OfflineCopy> {
  const profile = await offlineProfile();
  if (!profile?.offline) throw new Error("Offline copy unavailable.");
  const { salt, wrapped } = profile.offline;
  const key = await aes(Uint8Array.from(await open<number[]>(await passphraseKey(passphrase, salt), label(profile, "unlock"), wrapped)));
  const [home, services] = await Promise.all([read<Row>("home"), read<Row>("services")]);
  if (home?.id !== profile.id || !home.offline) throw new Error("No saved links.");
  const copy = await open<OfflineHome>(key, label(profile, "offline-home", home.revision, home.time), home.offline);
  const links = services?.id === profile.id && services.offline
    ? await open<OfflineLink[]>(key, label(profile, "offline-services", services.revision, services.time), services.offline) : [];
  if (profile.id !== cacheId() || Date.now() >= profile.expiresAt) throw new Error("Device access ended.");
  return { ...copy, savedAt: home.time, expiresAt: profile.expiresAt, services: links, checkedAt: services?.time };
}

export function mergeSummary(summary: ServiceSummary | DashboardDto, saved?: SavedDirectory) {
  if (!("directoryVersion" in summary)) return { dashboard: summary };
  const { directoryVersion, directoryRevision, directory: next, signals, ...live } = summary;
  const directory = next ?? (saved?.version === directoryVersion ? saved.directory : undefined);
  if (!directory) throw new Error("Service list changed. Please refresh.");
  const byId = new Map(signals.map(signal => [signal.id, signal]));
  function join(entry: Entry): DashboardResource {
    const signal = byId.get(entry.id);
    if (!signal) throw new Error("Service checks changed. Please refresh.");
    return { ...entry, ...signal, purpose: "service" };
  }
  const dashboard: DashboardDto = {
    ...live, groups: directory.groups.map(group => ({ ...group, resources: group.resources.map(join) })),
    ungroupedResources: directory.ungroupedResources.map(join)
  };
  const snapshot = directoryRevision === null ? undefined
    : { directory, version: directoryVersion, revision: directoryRevision, checkedAt: Date.now() };
  return { dashboard, snapshot };
}
