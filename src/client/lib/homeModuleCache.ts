import { apiGet, type DashboardUtilitiesSummaryDto } from "./api";
import { saveSection, type DeviceSession } from "./deviceCache";

const utilityLifetime = 15 * 60_000;
let device: DeviceSession | undefined;
export function setUtilityCache(session?: DeviceSession, saved?: {
  config: string; value: DashboardUtilitiesSummaryDto; loadedAt: number;
}) {
  device = session;
  if (saved && Date.now() - saved.loadedAt < utilityLifetime && saved.loadedAt <= Date.now()) {
    entries.set(saved.config, saved);
  }
}

const entries = new Map<string, { value: unknown; loadedAt: number; retry?: boolean }>();
const requests = new Map<string, { controller: AbortController; promise: Promise<unknown> }>();
let generation = 0;
export function clearHomeModuleCache() {
  generation += 1;
  device = undefined;
  requests.forEach(request => request.controller.abort());
  requests.clear(); entries.clear();
}
export function cachedHomeModule<T>(key: string): T | null {
  return (entries.get(key)?.value as T | undefined) ?? null;
}
export function loadHomeModule<T>(key: string, path: string, force = false): Promise<T> {
  const entry = entries.get(key);
  const utilities = key.startsWith("utilities:") && path === "/api/utilities/summary";
  const lifetime = utilities && device && !entry?.retry ? utilityLifetime : 60_000;
  if (!force && entry && Date.now() - entry.loadedAt < lifetime) return Promise.resolve(entry.value as T);
  const pending = requests.get(key);
  if (pending) return pending.promise as Promise<T>;
  const epoch = generation;
  const controller = new AbortController();
  const promise = apiGet<T>(path, { signal: controller.signal }).then(value => {
    if (epoch === generation && !controller.signal.aborted) {
      const loadedAt = Date.now();
      const summary = device && utilities ? value as DashboardUtilitiesSummaryDto : undefined;
      const retry = summary && [summary.weather, summary.releases].some(item => !item || item.error || item.stale);
      if (device && summary && !retry) {
        void saveSection(device, "utilities", { config: key, value: summary, loadedAt }, 0).catch(() => {});
      }
      entries.set(key, { value, loadedAt, retry });
      if (entries.size > 8) entries.delete(entries.keys().next().value!);
    }
    return value;
  }).finally(() => { if (requests.get(key)?.promise === promise) requests.delete(key); });
  requests.set(key, { controller, promise });
  return promise;
}
