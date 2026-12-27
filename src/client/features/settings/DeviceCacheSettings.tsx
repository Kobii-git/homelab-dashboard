import { useEffect, useState, type FormEvent } from "react";
import { cacheId, cacheSupported } from "../../lib/deviceCache";
import type { DeviceCacheController } from "../homepage/useDeviceCache";

function OfflineReadiness({ includeNotes, expiresAt }: { includeNotes: boolean; expiresAt: number }) {
  const [status, setStatus] = useState<"checking" | "ready" | "unavailable">("checking");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const workers = navigator.serviceWorker;
    if (!workers) { setStatus("unavailable"); return; }
    let timer: number;
    let port: MessagePort | undefined;
    function cancel() {
      clearTimeout(timer);
      port?.close();
    }
    function check() {
      cancel();
      const worker = workers.controller;
      setStatus("checking");
      timer = window.setTimeout(() => { cancel(); setStatus("unavailable"); }, 5000);
      if (!worker || worker.scriptURL !== location.origin + "/home-worker.js") return;
      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = event => {
        if (worker !== workers.controller || port !== channel.port1) return;
        cancel();
        setStatus(event.data === true && worker.state === "activated" ? "ready" : "unavailable");
      };
      try { worker.postMessage("home-startup-ready", [channel.port2]); }
      catch { cancel(); setStatus("unavailable"); }
    }
    check();
    workers.addEventListener("controllerchange", check);
    window.addEventListener("focus", check);
    return () => {
      cancel();
      workers.removeEventListener("controllerchange", check);
      window.removeEventListener("focus", check);
    };
  }, [attempt]);
  if (status === "checking") return <p role="status">Checking offline startup…</p>;
  if (status === "unavailable") return <>
    <p role="status">Offline startup unavailable. Keep a connection until this browser has saved the startup files.</p>
    <button type="button" onClick={() => setAttempt(value => value + 1)}>Check offline startup again</button>
  </>;
  return <p role="status">Offline startup ready. Read-only offline access includes links{includeNotes ? ", notes and timesheets" : ""} until {new Date(expiresAt).toLocaleString()}.</p>;
}

export function DeviceCacheSettings({ cache, refresh }: { cache: DeviceCacheController; refresh: () => void }) {
  const [offline, setOffline] = useState(false);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function enable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const passphrase = offline ? String(data.get("passphrase")) : null;
    if (passphrase !== null && (passphrase.trim().length < 12 || passphrase !== data.get("confirm"))) {
      setError("Use at least 12 characters and enter the same passphrase twice.");
      return;
    }
    setBusy(true); setError("");
    try {
      await cache.enable(passphrase, includeNotes);
      form.reset();
      setOffline(false); setIncludeNotes(false);
      refresh();
    } catch { setError("Could not save this device. Check HTTPS, browser storage and your session."); }
    finally { setBusy(false); }
  }
  const profile = cache.session?.profile;
  return <section className="hp-card device-options">
    <h3>Dashboard on this device</h3>
    <p>On a trusted browser, keep an encrypted copy of Home and Work, including bookmarks and trash, layouts, saved notes, prompts, timesheets, service links, weather, selected backgrounds and display settings. Sign-in is still required for the full dashboard.</p>
    {profile ? <>
      <p role="status">{cache.saved ? "Dashboard saved on this device." : "Device copy incomplete. Waiting for Home, settings and services to finish saving."}</p>
      {!cache.saved && <button type="button" onClick={() => { cache.retry(); refresh(); }}>Retry saving device copy</button>}
      {profile.offline && cache.saved && <OfflineReadiness includeNotes={profile.includeNotes} expiresAt={profile.expiresAt} />}
      <button type="button" onClick={() => void cache.clear()}>Remove dashboard from this device</button>
    </> : cacheId() ? <>
      <p>Reload to use the existing device copy.</p>
      <button type="button" onClick={() => void cache.clear()}>Remove dashboard from this device</button>
    </> : cacheSupported() ? <form onSubmit={enable}>
      <label className="hp-check"><input type="checkbox" checked={offline} onChange={e => setOffline(e.target.checked)} />
        Allow read-only offline access</label>
      {offline && <>
        <p>Choose a separate passphrase for bookmarks and service links. Never reuse your admin password. While disconnected, this browser cannot detect a remote sign-out until it reconnects or the session expires.</p>
        <label className="hp-check"><input type="checkbox" checked={includeNotes} onChange={e => setIncludeNotes(e.target.checked)} />
          Include saved notes and timesheets offline</label>
        <label>Offline passphrase<input name="passphrase" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
        <label>Confirm offline passphrase<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
      </>}
      {error && <p role="alert">{error}</p>}
      <button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Save dashboard on this device"}</button>
    </form> : <p>Open over HTTPS with browser storage enabled to save this dashboard.</p>}
    <p className="muted-copy">Signing out or removing this copy clears it from this browser. To change offline access, remove the copy and save it again.</p>
  </section>;
}
