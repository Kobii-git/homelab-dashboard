import { useSyncExternalStore } from "react";

// Only non-sensitive display preferences belong in this per-tab fallback.
const memory = new Map<string, string | null>();
const listeners = new Set<() => void>();
let blocked = false;

function unavailable() {
  if (blocked) return;
  blocked = true;
  queueMicrotask(() => listeners.forEach(listener => listener()));
}

export const preferences = {
  getItem(key: string) {
    if (!memory.has(key)) {
      try { memory.set(key, localStorage.getItem(key)); } catch { unavailable(); }
    }
    return memory.get(key) ?? null;
  },
  setItem(key: string, value: string | null) {
    memory.set(key, value);
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch { unavailable(); }
  },
};

export function useStorageUnavailable() {
  return useSyncExternalStore(listener => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, () => blocked);
}
