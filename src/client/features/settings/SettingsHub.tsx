import { lazy, useState, type ReactNode } from "react";
import { PageHeader } from "../../components/Primitives";
import { LazyView } from "../../components/LazyView";
import { useHomepage } from "../homepage/useHomepage";
import { useHomepageWorkspace } from "../homepage/useHomepageWorkspace";
import { DeviceCacheSettings } from "./DeviceCacheSettings";
import type { DeviceCacheController } from "../homepage/useDeviceCache";
import { deviceFavoritesSupported } from "../homepage/useDeviceFavorites";
const BookmarkManager = lazy(() => import("../homepage/BookmarkManager").then(module => ({ default: module.BookmarkManager })));
const DataBackups = lazy(() => import("../homepage/DataBackups").then(module => ({ default: module.DataBackups })));
const HomepagePreferences = lazy(() => import("../homepage/HomepagePreferences").then(module => ({ default: module.HomepagePreferences })));

export type SettingsSection = "homepage" | "bookmarks" | "services" | "integrations" | "backups";
const sections: { id: SettingsSection; label: string }[] = [
  { id: "homepage", label: "Appearance & widgets" }, { id: "bookmarks", label: "Bookmarks & folders" },
  { id: "services", label: "Services & checks" }, { id: "integrations", label: "Integrations & system" },
  { id: "backups", label: "Data & backups" },
];
export function SettingsHub({ cache, refreshCache, section, onSection, services, system, onRestored, deviceFavoritesEnabled, onDeviceFavoritesChange }: {
  cache: DeviceCacheController;
  refreshCache: () => void;
  section: SettingsSection; onSection: (section: SettingsSection) => void;
  services: ReactNode; system: ReactNode; onRestored: () => Promise<void>;
  deviceFavoritesEnabled: boolean; onDeviceFavoritesChange: (enabled: boolean) => Promise<void>;
}) {
  const home = useHomepage();
  const [workspace, setWorkspace] = useHomepageWorkspace();
  const [savingDeviceFavorites, setSavingDeviceFavorites] = useState(false);
  const [deviceFavoritesError, setDeviceFavoritesError] = useState("");
  async function changeDeviceFavorites(enabled: boolean) {
    setSavingDeviceFavorites(true);
    setDeviceFavoritesError("");
    try {
      await onDeviceFavoritesChange(enabled);
    } catch (error) {
      setDeviceFavoritesError(error instanceof Error ? error.message : "Could not update this device.");
    } finally {
      setSavingDeviceFavorites(false);
    }
  }
  return <main className="view-shell settings-hub">
    <PageHeader title="Settings" subtitle="A space that works the way you do." />
    <div className="settings-layout">
    <nav className="settings-sections" aria-label="Settings sections">
      {sections.map(item => <button key={item.id} className={section === item.id ? "active" : ""} aria-current={section === item.id ? "page" : undefined} onClick={() => onSection(item.id)}>{item.label}</button>)}
    </nav>
    <div className="settings-content">
    {(section === "homepage" || section === "bookmarks") && <>
      <div className="segmented-control settings-workspace" role="group" aria-label="Workspace settings">
        {(["home", "work"] as const).map(id => <button key={id} aria-pressed={workspace === id} className={workspace === id ? "active" : ""} onClick={() => setWorkspace(id)}>{id === "home" ? "Home" : "Work"}</button>)}
      </div>
      {home.error && <div className="hp-notice" role="alert">{home.error} <button onClick={() => void home.refresh()}>Reload saved data</button></div>}
      <LazyView key={section}>{section === "homepage" ? <HomepagePreferences key={workspace} home={home} workspace={workspace} /> : home.snapshot ? <BookmarkManager key={workspace} home={home} workspace={workspace} manage /> : <p role="status">Loading bookmarks…</p>}</LazyView>
      {section === "homepage" && <section className="hp-card">
        <h3>Faster startup</h3>
        <label className="hp-check">
          <input type="checkbox" checked={deviceFavoritesEnabled} disabled={savingDeviceFavorites || !deviceFavoritesSupported()}
            aria-describedby="device-favorites-description" onChange={event => void changeDeviceFavorites(event.target.checked)} />
          Keep favorite bookmarks on this device
        </label>
        <p id="device-favorites-description" className="muted-copy">
          {deviceFavoritesSupported()
            ? "Save an encrypted copy of favorite bookmarks in this browser. The dashboard checks your session and opens them while the rest of Home or Work loads. Use this on a trusted device."
            : "Open the dashboard over HTTPS to enable this setting."}
        </p>
        {deviceFavoritesError && <p role="alert">{deviceFavoritesError}</p>}
      </section>}
      {section === "homepage" && <DeviceCacheSettings cache={cache} refresh={refreshCache} />}
    </>}
    {section === "services" && <LazyView key={section}>{services}</LazyView>}
    {section === "integrations" && <LazyView key={section}>{system}</LazyView>}
    {section === "backups" && <LazyView><DataBackups onRestored={onRestored} /></LazyView>}
    </div>
    </div>
  </main>;
}
