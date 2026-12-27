import { useEffect, useRef, useState, type FormEvent } from "react";
import { Lock, RefreshCw, WifiOff } from "lucide-react";
import { weekdays } from "../../../shared/timesheet";
import {
  cacheId, cacheMarker, offlineProfile, removeDeviceCache, safeLink, unlockCopy, type OfflineCopy, type OfflineLink
} from "../../lib/deviceCache";
import { initialsFor } from "../../components/SiteIcon";

export function SavedLinks({ links, query = "" }: { links: OfflineLink[]; query?: string }) {
  const [limit, setLimit] = useState(60);
  const search = query.toLocaleLowerCase().trim();
  const matches = links.filter(link => safeLink(link.url) && (!search ||
    (link.name + " " + link.group + " " + link.url).toLocaleLowerCase().includes(search)));
  if (!matches.length) return <p className="muted-copy">{search ? "No matching links." : "No saved links."}</p>;
  return <>
    <div className="saved-links">
      {matches.slice(0, limit).map(({ url, name, status, favorite, group }, index) =>
        <a key={index} href={url} rel="noopener noreferrer" target="_blank">
          <span aria-hidden="true">{initialsFor(name)}</span>
          <span><strong>{favorite && "★ "}{name}</strong><small>{group || new URL(url).hostname}</small>
            {status && <small>Last known status · {status}</small>}</span>
        </a>)}
    </div>
    {matches.length > limit && <button onClick={() => setLimit(limit + 60)}>Show more links</button>}
  </>;
}

// Kept in the public entry bundle so it can run without fetching any lazy chunks.
// This tree has no editor, administration, health-check or mutation controls.
export function OfflineDashboard({ retry, message }: { retry: () => void; message: string }) {
  const [available, setAvailable] = useState(false);
  const [copy, setCopy] = useState<OfflineCopy>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [workspace, setWorkspace] = useState<"home" | "work">("home");
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const generation = useRef(0);
  function lock() {
    generation.current++;
    setCopy(undefined); setQuery(""); setError(""); setBusy(false);
    if (input.current) input.current.value = "";
  }
  useEffect(() => {
    let active = true;
    void offlineProfile().then(profile => { if (active) setAvailable(Boolean(profile)); }).catch(() => {});
    function removed() { lock(); setAvailable(false); }
    function changed(event: StorageEvent) {
      if (!event.key || event.key === cacheMarker) removed();
    }
    window.addEventListener("homelab:device-removed", removed);
    window.addEventListener("storage", changed);
    window.addEventListener("pagehide", lock);
    return () => {
      active = false;
      generation.current++;
      window.removeEventListener("homelab:device-removed", removed);
      window.removeEventListener("storage", changed);
      window.removeEventListener("pagehide", lock);
    };
  }, []);
  useEffect(() => {
    if (!copy) return;
    heading.current?.focus();
    let timer: number;
    const expiresAt = copy.expiresAt;
    function check() {
      if (!cacheId() || Date.now() >= expiresAt) {
        lock(); setAvailable(false);
        void offlineProfile().catch(() => {});
      } else timer = window.setTimeout(check, Math.min(60_000, expiresAt - Date.now()));
    }
    check();
    return () => clearTimeout(timer);
  }, [copy]);
  async function unlock(event: FormEvent) {
    event.preventDefault();
    const epoch = generation.current;
    setBusy(true); setError("");
    const passphrase = input.current!.value;
    input.current!.value = "";
    try {
      const next = await unlockCopy(passphrase);
      if (epoch === generation.current) setCopy(next);
    } catch {
      if (epoch === generation.current) setError("Could not unlock the copy. Check the passphrase or reconnect to update it.");
    } finally { if (epoch === generation.current) setBusy(false); }
  }
  if (!copy) return <>
    <h2>Dashboard unavailable</h2>
    <p role="alert">{message}</p>
    <button className="primary-button" type="button" onClick={retry}>Retry</button>
    {available && <form className="hp-card device-unlock" onSubmit={unlock}>
      <h3><Lock size={17} aria-hidden="true" /> Read-only dashboard</h3>
      <label>Offline passphrase<input type="password" required maxLength={256} autoComplete="off" ref={input} /></label>
      {error && <p role="alert">{error}</p>}
      <button className="primary-button" disabled={busy}>{busy ? "Unlocking…" : "Unlock offline copy"}</button>
      <button type="button" onClick={async () => {
        if (!window.confirm("Remove this browser’s saved dashboard and offline copy?")) return;
        lock();
        try { await removeDeviceCache(); setAvailable(false); }
        catch { setError("Clear this site's browser data to finish removing the copy."); }
      }}>Remove device copy</button>
    </form>}
  </>;
  const notes = copy.notes?.[workspace];
  return <section className="device-offline" aria-label="Offline dashboard">
    <header>
      <h2 ref={heading} tabIndex={-1}><WifiOff aria-hidden="true" size={20} /> Offline · Read only</h2>
      <button type="button" onClick={retry}><RefreshCw aria-hidden="true" size={15} /> Reconnect</button>
      <button type="button" onClick={() => { lock(); requestAnimationFrame(() => input.current?.focus()); }}><Lock aria-hidden="true" size={15} /> Lock</button>
    </header>
    <p role="status">Saved {new Date(copy.savedAt).toLocaleString()}. Links still need a connection to their destination.</p>
    <div className="device-tools">
      <div className="segmented-control">
        {(["home", "work"] as const).map(id => <button key={id} aria-pressed={id === workspace}
          className={id === workspace ? "active" : ""} onClick={() => setWorkspace(id)}>{id === "home" ? "Home" : "Work"}</button>)}
      </div>
      <input type="search" aria-label="Filter saved links" placeholder="Filter links and folders…" value={query}
        onChange={e => setQuery(e.target.value)} />
    </div>
    <h3>Bookmarks</h3>
    <SavedLinks key={workspace} links={copy.links[workspace]} query={query} />
    <h3>Services</h3>
    {copy.checkedAt && <p>Last checked {new Date(copy.checkedAt).toLocaleString()}</p>}
    <SavedLinks links={copy.services} query={query} />
    {notes && notes.length > 0 && <><h3>Saved notes</h3>{notes.map((note, i) =>
      <details key={workspace + i}><summary>{note.title}</summary><p>{note.text}</p></details>)}</>}
    {workspace === "work" && Boolean(copy.weeks?.length) && <><h3>Timesheets</h3>{copy.weeks?.map(week =>
      <details key={week.weekStart}><summary>Week of {week.weekStart}</summary>
        {week.days.map((text, i) => text && <div key={i}><strong>{weekdays[i]}</strong><p>{text}</p></div>)}
      </details>)}</>}
  </section>;
}
