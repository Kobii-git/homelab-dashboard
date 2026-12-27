import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { HomepageSnapshot, WorkspaceId } from "../../../shared/homepage";
import { apiGet } from "../../lib/api";
import { useHomepageSnapshot } from "./useHomepage";

const storageKey = "homelab-device-favorites-v1";
const preferenceChanged = "homelab:device-favorites";
const maxStoredLength = 64_000;
const workspaces = ["home", "work"] as const;

type Favorite = { id: string; name: string; url: string };
export type DeviceFavorites = Record<WorkspaceId, Favorite[]>;
export type DeviceFavoritesAccess = { key: string; revision: number };
type Stored = { id: string; revision?: number; iv?: string; ciphertext?: string };
type Unlocked = { id: string; key: CryptoKey; favorites: DeviceFavorites | null };

export function deviceFavoritesSupported() {
  return window.location.protocol === "https:" && Boolean(window.crypto.subtle);
}

function readStored(): Stored | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw && raw.length <= maxStoredLength) {
      const entry: Stored = JSON.parse(raw);
      if (typeof entry?.id === "string") return entry;
    }
  } catch {
    // Storage can be blocked or the saved value can be corrupt.
  }
  return null;
}

export function getDeviceFavoritesId() {
  return deviceFavoritesSupported() ? readStored()?.id ?? null : null;
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(preferenceChanged, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(preferenceChanged, listener);
  };
}

function toBase64(bytes: ArrayBuffer | Uint8Array) {
  return btoa(Array.from(new Uint8Array(bytes), byte => String.fromCharCode(byte)).join(""));
}

function fromBase64(value: string) {
  return Uint8Array.from(atob(value), character => character.charCodeAt(0));
}

function associatedData(id: string, revision: number) {
  return new TextEncoder().encode(JSON.stringify([storageKey, id, revision]));
}

function favoritesFrom(snapshot: HomepageSnapshot): DeviceFavorites {
  const favorites: DeviceFavorites = { home: [], work: [] };
  for (const workspace of workspaces) {
    const layout = snapshot.data.workspaces[workspace].layout;
    if (!layout.widgets.some(widget => widget.id === "favorites" && widget.enabled)) continue;
    favorites[workspace] = snapshot.bookmarks
      .filter(bookmark => bookmark.workspaceId === workspace && bookmark.favorite && !bookmark.deletedAt)
      .slice(0, 24)
      .map(({ id, name, url }) => ({ id, name, url }));
  }
  return favorites;
}

async function openStored(id: string, access: DeviceFavoritesAccess): Promise<Unlocked> {
  const key = await crypto.subtle.importKey("raw", fromBase64(access.key), "AES-GCM", false, ["encrypt", "decrypt"]);
  const stored = readStored();
  if (stored?.id === id && stored.revision === access.revision && stored.iv && stored.ciphertext) {
    try {
      const plaintext = await crypto.subtle.decrypt({
        name: "AES-GCM", iv: fromBase64(stored.iv), additionalData: associatedData(id, access.revision)
      }, key, fromBase64(stored.ciphertext));
      return { id, key, favorites: JSON.parse(new TextDecoder().decode(plaintext)) as DeviceFavorites };
    } catch {
      // A different session or damaged cache falls back to the server.
    }
  }
  return { id, key, favorites: null };
}

export function useDeviceFavorites() {
  const id = useSyncExternalStore(subscribe, getDeviceFavoritesId, () => null);
  const [unlocked, setUnlocked] = useState<Unlocked | null>(null);
  const generation = useRef(0);
  const session = id === unlocked?.id ? unlocked : null;
  const snapshot = useHomepageSnapshot(Boolean(session));

  useEffect(() => {
    if (!session || !snapshot) return;
    let active = true;
    const { id, key } = session;
    const { revision } = snapshot;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plaintext = new TextEncoder().encode(JSON.stringify(favoritesFrom(snapshot)));
    if (plaintext.byteLength > 45_000) return;
    void crypto.subtle.encrypt({
      name: "AES-GCM", iv, additionalData: associatedData(id, revision)
    }, key, plaintext).then(ciphertext => {
      const current = readStored();
      if (active && current?.id === id && (current.revision ?? -1) <= revision) {
        localStorage.setItem(storageKey, JSON.stringify({
          id, revision, iv: toBase64(iv), ciphertext: toBase64(ciphertext)
        }));
      }
    }).catch(() => {
      // Storage or encryption failure leaves the normal online path available.
    });
    return () => { active = false; };
  }, [session, snapshot]);

  async function unlock(id: string, access: DeviceFavoritesAccess) {
    const opened = await openStored(id, access);
    if (getDeviceFavoritesId() === id) setUnlocked(opened);
  }

  function clear() {
    generation.current += 1;
    setUnlocked(null);
    try { localStorage.removeItem(storageKey); } catch { /* Storage may be blocked. */ }
    window.dispatchEvent(new Event(preferenceChanged));
  }

  async function setEnabled(enabled: boolean) {
    if (!enabled) {
      clear();
      return;
    }
    const currentGeneration = generation.current;
    const { deviceFavorites } = await apiGet<{ deviceFavorites?: DeviceFavoritesAccess }>("/api/auth/me?deviceFavorites=1");
    if (generation.current !== currentGeneration) return;
    if (!deviceFavorites) throw new Error("Sign in over HTTPS to save favorites on this device.");
    const id = crypto.randomUUID();
    localStorage.setItem(storageKey, JSON.stringify({ id }));
    try {
      await unlock(id, deviceFavorites);
    } catch (error) {
      if (getDeviceFavoritesId() === id) clear();
      throw error;
    }
    window.dispatchEvent(new Event(preferenceChanged));
  }

  return { enabled: Boolean(id), favorites: session?.favorites ?? null, unlock, clear, setEnabled };
}
