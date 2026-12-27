import { createContext, useEffect, useRef, useState } from "react";
import { apiGet, type DashboardDto, type SystemSettingsDto } from "../../lib/api";
import {
  cacheId, cacheMarker, enroll, InvalidDeviceSession, loadSection, mergeSummary, offlineHome, offlineServices, removeDeviceCache,
  resumeDevice, saveSection, type CacheAccess, type DeviceSession, type SavedDirectory, type ServiceSummary
} from "../../lib/deviceCache";
import { restoreHomepage, useHomepageSnapshot } from "./useHomepage";
import { setUtilityCache } from "../../lib/homeModuleCache";

export const DeviceContext = createContext<DeviceSession | undefined>(undefined);
type SavedRevisions = Partial<Record<"home" | "settings" | "services", number | null>>;

export function useDeviceCache(settings: SystemSettingsDto) {
  const [session, setSession] = useState<DeviceSession>();
  const [preview, setPreview] = useState<SavedDirectory>();
  const [warning, setWarning] = useState("");
  const [stored, setStored] = useState<SavedRevisions>({});
  const [attempt, setAttempt] = useState(0);
  const active = useRef<DeviceSession | undefined>(undefined);
  const directory = useRef<SavedDirectory | undefined>(undefined);
  const generation = useRef(0);
  const snapshot = useHomepageSnapshot(Boolean(session));
  const storageError = "Could not update the device copy. The dashboard will keep using the server.";

  function reset() {
    generation.current++;
    directory.current = undefined;
    setStored({});
    active.current = undefined;
    setUtilityCache(undefined);
    setSession(undefined);
    setPreview(undefined);
    setWarning("");
  }
  async function clear() {
    reset();
    try { await removeDeviceCache(); }
    catch { setWarning("Clear this site's browser data to finish removing the device copy."); }
  }
  useEffect(() => {
    function changed(event: StorageEvent) {
      if (event.key !== null && event.key !== cacheMarker) return;
      reset();
      if (event.newValue) setWarning("A dashboard copy was enabled in another tab. Reload to use it here.");
    }
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);

  function activate(value: DeviceSession) {
    active.current = value;
    setSession(value);
    setUtilityCache(value);
  }

  async function resume(id: string, access: CacheAccess, current: () => boolean) {
    const epoch = generation.current;
    const valid = () => epoch === generation.current && current() && id === cacheId();
    try {
      const value = await resumeDevice(id, access);
      // Each section can be fetched again independently. A failed read must
      // never discard a verified profile or the other encrypted sections.
      const [home, config, services, utilities] = await Promise.all([
        loadSection(value, "home", access.revision).catch(() => undefined),
        loadSection(value, "settings", access.revision).catch(() => undefined),
        loadSection(value, "services").catch(() => undefined),
        loadSection(value, "utilities").catch(() => undefined)
      ]);
      if (!valid()) return;
      activate(value);
      if (home?.revision === access.revision) restoreHomepage(home);
      setStored({ home: home?.revision, settings: config?.revision, services: services?.revision });
      directory.current = services;
      if (services?.revision === access.revision) setPreview(services);
      if (config?.revision === access.revision) {
        setUtilityCache(value, utilities);
        return config;
      }
    } catch (error) {
      if (!valid()) return;
      if (error instanceof InvalidDeviceSession) {
        await clear();
        setWarning("Device copy unavailable or from a previous session. Enable it again in Settings.");
      } else setWarning("Could not read the device copy. Reload to try again. Your copy is still stored.");
    }
  }

  async function enable(passphrase: string | null, includeNotes: boolean) {
    const epoch = generation.current;
    const { deviceCache } = await apiGet<{ deviceCache?: CacheAccess }>("/api/auth/me?deviceCache=1");
    if (!deviceCache || epoch !== generation.current) throw new Error("Sign in over HTTPS to save this dashboard.");
    const value = await enroll(deviceCache, passphrase, includeNotes, () => epoch === generation.current);
    if (epoch !== generation.current) return;
    reset();
    activate(value);
  }

  useEffect(() => {
    if (!session || !snapshot || snapshot.revision < session.initialRevision || stored.home === snapshot.revision) return;
    let current = true;
    const projection = session.offlineKey ? offlineHome(snapshot, session.profile.includeNotes) : undefined;
    void saveSection(session, "home", snapshot, snapshot.revision, projection).catch(() => false).then(ok => {
      if (current && session === active.current) setStored(old => ({ ...old, home: ok ? snapshot.revision : null }));
    });
    return () => { current = false; };
  }, [session, snapshot, attempt]);

  useEffect(() => {
    const revision = settings.revision;
    if (!session || revision === undefined || revision < session.initialRevision || stored.settings === revision) return;
    let current = true;
    void saveSection(session, "settings", settings, revision).catch(() => false).then(ok => {
      if (current && session === active.current) setStored(old => ({ ...old, settings: ok ? revision : null }));
    });
    return () => { current = false; };
  }, [session, settings, attempt]);

  async function summary(signal: AbortSignal) {
    const owner = active.current;
    const base = directory.current;
    const result = await apiGet<DashboardDto | ServiceSummary>("/api/dashboard/summary", {
      signal, prefer: owner ? `omit-bookmarks, service-directory=${base?.version ?? "new"}` : "omit-bookmarks"
    });
    const { dashboard, snapshot } = mergeSummary(result, base);
    if (owner && active.current === owner && !signal.aborted && snapshot) {
      if (!owner.offlineKey && base?.revision === snapshot.revision && base.version === snapshot.version) return dashboard;
      void saveSection(owner, "services", snapshot, snapshot.revision,
        owner.offlineKey ? offlineServices(dashboard) : undefined, snapshot.checkedAt)
        .catch(() => false).then(ok => {
          if (active.current !== owner || signal.aborted) return;
          const latest = directory.current;
          if (latest && (latest.revision > snapshot.revision ||
            (latest.revision === snapshot.revision && latest.checkedAt > snapshot.checkedAt))) return;
          if (ok) directory.current = snapshot;
          setStored(old => ({ ...old, services: ok ? snapshot.revision : null }));
        });
    }
    return dashboard;
  }

  const revision = snapshot?.revision;
  const saved = revision !== undefined && settings.revision === revision &&
    stored.home === revision && stored.settings === revision && stored.services === revision;
  const retry = () => setAttempt(value => value + 1);
  // Enrollment can observe a newer configuration than the open Settings page.
  // Read the just-activated session even before React commits the new profile.
  const requiredRevision = () => Math.max(active.current?.initialRevision ?? -1, directory.current?.revision ?? -1);
  return { enable, clear, resume, summary, preview, session, saved, retry, requiredRevision,
    warning: warning || (Object.values(stored).includes(null) ? storageError : "") };
}
export type DeviceCacheController = ReturnType<typeof useDeviceCache>;
